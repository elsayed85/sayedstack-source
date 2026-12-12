package app_test

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-jose/go-jose/v4"
	"github.com/go-jose/go-jose/v4/jwt"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/app"
	"github.com/elsayed85/sayedstack-auth/internal/identity/adapters/github"
	"github.com/elsayed85/sayedstack-auth/internal/keys"
	"github.com/elsayed85/sayedstack-auth/internal/platform/config"
	"github.com/elsayed85/sayedstack-auth/internal/platform/database/pgtest"
)

const (
	siteOrigin = "https://sayedstack.com"
	siteRedir  = "https://sayedstack.com/auth/callback"
	apiAud     = "https://api.sayedstack.com"
	// RFC 7636 Appendix B.
	verifier  = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
	challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
)

// fakeGitHub checks our PKCE on the GitHub leg and returns a fixed profile.
type fakeGitHub struct {
	*httptest.Server
	mu         sync.Mutex
	challenges map[string]string // code → challenge seen at authorize
}

func newFakeGitHub(t *testing.T) *fakeGitHub {
	f := &fakeGitHub{challenges: map[string]string{}}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /login/oauth/access_token", func(w http.ResponseWriter, r *http.Request) {
		require.NoError(t, r.ParseForm())
		f.mu.Lock()
		want := f.challenges[r.PostForm.Get("code")]
		f.mu.Unlock()
		sum := sha256.Sum256([]byte(r.PostForm.Get("code_verifier")))
		if want == "" || base64.RawURLEncoding.EncodeToString(sum[:]) != want {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"error":"bad_verification_code"}`))
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"access_token":"gho_test","token_type":"bearer"}`))
	})
	mux.HandleFunc("GET /user", func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"id": 4242, "login": "octo", "name": "Octo Cat", "avatar_url": "https://avatars.githubusercontent.com/u/4242"}`))
	})
	f.Server = httptest.NewServer(mux)
	t.Cleanup(f.Close)
	return f
}

// approve simulates the user approving on GitHub: it records the challenge
// for a code and returns the callback URL GitHub would redirect to.
func (f *fakeGitHub) approve(t *testing.T, authorizeURL, code string) string {
	u, err := url.Parse(authorizeURL)
	require.NoError(t, err)
	q := u.Query()
	require.Equal(t, "S256", q.Get("code_challenge_method"))
	f.mu.Lock()
	f.challenges[code] = q.Get("code_challenge")
	f.mu.Unlock()
	return q.Get("redirect_uri") + "?code=" + code + "&state=" + url.QueryEscape(q.Get("state"))
}

type stack struct {
	t       *testing.T
	srv     *httptest.Server
	app     *app.App
	github  *fakeGitHub
	browser *http.Client
	pool    *pgxpool.Pool
	hooks   *hookRecorder
}

type hookRecorder struct {
	*httptest.Server
	mu    sync.Mutex
	calls []string
}

func newStack(t *testing.T) *stack {
	t.Helper()
	dbURL := pgtest.NewURL(t)
	gh := newFakeGitHub(t)
	hooks := &hookRecorder{}
	hooks.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		hooks.mu.Lock()
		hooks.calls = append(hooks.calls, r.Header.Get("Authorization")+" "+string(b))
		hooks.mu.Unlock()
		w.WriteHeader(http.StatusNoContent)
	}))
	t.Cleanup(hooks.Close)

	keyPEM, err := keys.Generate()
	require.NoError(t, err)
	keyFile := filepath.Join(t.TempDir(), "signing-key.pem")
	require.NoError(t, os.WriteFile(keyFile, keyPEM, 0o600))

	srv := httptest.NewUnstartedServer(nil)
	srv.StartTLS()
	t.Cleanup(srv.Close)

	cfg, err := config.Load(func(k string) string {
		return map[string]string{
			"AUTH_ISSUER":          srv.URL,
			"DATABASE_URL":         dbURL,
			"SIGNING_KEY_FILE":     keyFile,
			"REFRESH_TOKEN_KEY":    base64.StdEncoding.EncodeToString([]byte("0123456789abcdef0123456789abcdef")),
			"GITHUB_CLIENT_ID":     "gh-client",
			"GITHUB_CLIENT_SECRET": "gh-secret",
			"ADMIN_IDENTITIES":     "github:1",
			"CLIENTS_FILE":         "../../config/clients.production.json",
			"DELETION_HOOKS":       "content=" + hooks.URL + "/internal/v1/user-deletions",
		}[k]
	})
	require.NoError(t, err)
	a, err := app.New(context.Background(), cfg, slog.New(slog.NewJSONHandler(io.Discard, nil)),
		app.WithGitHubEndpoints(github.Endpoints{AuthURL: gh.URL + "/login/oauth/authorize", TokenURL: gh.URL + "/login/oauth/access_token", APIURL: gh.URL}))
	require.NoError(t, err)
	t.Cleanup(a.Close)
	srv.Config.Handler = a.Handler()

	jar, err := cookiejar.New(nil)
	require.NoError(t, err)
	browser := srv.Client()
	browser.Jar = jar
	browser.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }

	pool, err := pgxpool.New(context.Background(), dbURL)
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	return &stack{t: t, srv: srv, app: a, github: gh, browser: browser, pool: pool, hooks: hooks}
}

func (s *stack) get(path string, header http.Header) *http.Response {
	s.t.Helper()
	req, err := http.NewRequest(http.MethodGet, s.abs(path), nil)
	require.NoError(s.t, err)
	for k, v := range header {
		req.Header[k] = v
	}
	resp, err := s.browser.Do(req)
	require.NoError(s.t, err)
	s.t.Cleanup(func() { _ = resp.Body.Close() })
	return resp
}

func (s *stack) abs(path string) string {
	if strings.HasPrefix(path, "http") {
		return path
	}
	return s.srv.URL + path
}

func (s *stack) post(path string, form url.Values, header http.Header) *http.Response {
	s.t.Helper()
	req, err := http.NewRequest(http.MethodPost, s.abs(path), strings.NewReader(form.Encode()))
	require.NoError(s.t, err)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Origin", siteOrigin)
	for k, v := range header {
		req.Header[k] = v
	}
	resp, err := s.browser.Do(req)
	require.NoError(s.t, err)
	s.t.Cleanup(func() { _ = resp.Body.Close() })
	return resp
}

func readJSON(t *testing.T, resp *http.Response) map[string]any {
	t.Helper()
	var m map[string]any
	require.NoError(t, json.NewDecoder(resp.Body).Decode(&m))
	return m
}

var loginLink = regexp.MustCompile(`href="(/login/github\?request=[^"]+)"`)

// signIn drives the browser through /authorize, GitHub and the callback and
// returns the authorization response parameters.
func (s *stack) signIn() url.Values {
	s.t.Helper()
	q := url.Values{
		"client_id": {"web"}, "redirect_uri": {siteRedir}, "response_type": {"code"},
		"code_challenge": {challenge}, "code_challenge_method": {"S256"},
		"state": {"xyz"}, "scope": {"account votes:write"}, "resource": {apiAud},
	}
	resp := s.get("/authorize?"+q.Encode(), nil)
	require.Equal(s.t, http.StatusOK, resp.StatusCode)
	page, _ := io.ReadAll(resp.Body)
	m := loginLink.FindStringSubmatch(string(page))
	require.Len(s.t, m, 2, "sign-in page links to GitHub login")

	resp = s.get(strings.ReplaceAll(m[1], "&amp;", "&"), nil)
	require.Equal(s.t, http.StatusFound, resp.StatusCode)
	callback := s.github.approve(s.t, resp.Header.Get("Location"), "gh-code-"+time.Now().Format("150405.000000"))
	require.True(s.t, strings.HasPrefix(callback, s.srv.URL+"/callback/github"))

	resp = s.get(callback, nil)
	require.Equal(s.t, http.StatusFound, resp.StatusCode)
	loc, err := url.Parse(resp.Header.Get("Location"))
	require.NoError(s.t, err)
	require.Equal(s.t, siteRedir, loc.Scheme+"://"+loc.Host+loc.Path)
	return loc.Query()
}

func (s *stack) exchange(code string) map[string]any {
	s.t.Helper()
	resp := s.post("/token", url.Values{
		"grant_type": {"authorization_code"}, "client_id": {"web"}, "code": {code},
		"redirect_uri": {siteRedir}, "code_verifier": {verifier},
	}, nil)
	require.Equal(s.t, http.StatusOK, resp.StatusCode)
	return readJSON(s.t, resp)
}

func (s *stack) refreshCookie() string {
	u, _ := url.Parse(s.srv.URL)
	for _, c := range s.browser.Jar.Cookies(u) {
		if c.Name == "__Host-rt_web" {
			return c.Value
		}
	}
	return ""
}

// verifyWithJWKS checks the token using only the published JWKS, the way
// Content and any other resource server will.
func (s *stack) verifyWithJWKS(raw string) map[string]any {
	s.t.Helper()
	var set jose.JSONWebKeySet
	resp := s.get("/jwks.json", nil)
	require.NoError(s.t, json.NewDecoder(resp.Body).Decode(&set))
	tok, err := jwt.ParseSigned(raw, []jose.SignatureAlgorithm{jose.ES256})
	require.NoError(s.t, err)
	keys := set.Key(tok.Headers[0].KeyID)
	require.Len(s.t, keys, 1)
	var claims map[string]any
	require.NoError(s.t, tok.Claims(keys[0].Key, &claims))
	return claims
}

func TestE2E_FullPKCEFlow(t *testing.T) {
	s := newStack(t)

	// Discovery points at this server.
	md := readJSON(t, s.get("/.well-known/oauth-authorization-server", nil))
	require.Equal(t, s.srv.URL, md["issuer"])

	params := s.signIn()
	require.Equal(t, "xyz", params.Get("state"))
	require.Equal(t, s.srv.URL, params.Get("iss"))

	tok := s.exchange(params.Get("code"))
	require.Equal(t, "Bearer", tok["token_type"])
	require.Equal(t, "account votes:write", tok["scope"])
	require.NotContains(t, tok, "refresh_token")
	firstRefresh := s.refreshCookie()
	require.NotEmpty(t, firstRefresh)

	claims := s.verifyWithJWKS(tok["access_token"].(string))
	require.Equal(t, []any{apiAud, s.srv.URL}, claims["aud"])
	require.Equal(t, s.srv.URL, claims["iss"])
	require.Equal(t, "octo", claims["login"])
	require.Equal(t, "member", claims["role"])
	require.Equal(t, "web", claims["client_id"])

	me := s.get("/v1/me", http.Header{"Authorization": {"Bearer " + tok["access_token"].(string)}})
	require.Equal(t, http.StatusOK, me.StatusCode)
	body := readJSON(t, me)
	require.Equal(t, "octo", body["login"])
	require.Equal(t, "github", body["identities"].([]any)[0].(map[string]any)["provider"])

	// Silent refresh from the cookie; the cookie rotates.
	resp := s.post("/token", url.Values{"grant_type": {"refresh_token"}, "client_id": {"web"}}, nil)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	require.NotEqual(t, firstRefresh, s.refreshCookie())
	rotated := s.refreshCookie()

	// A second app signs in from the Auth session, with no GitHub round trip.
	dash := url.Values{
		"client_id": {"dashboard"}, "redirect_uri": {"https://dashboard.sayedstack.com/auth/callback"}, "response_type": {"code"},
		"code_challenge": {challenge}, "code_challenge_method": {"S256"},
	}
	resp = s.get("/authorize?"+dash.Encode(), nil)
	require.Equal(t, http.StatusFound, resp.StatusCode)
	require.Contains(t, resp.Header.Get("Location"), "https://dashboard.sayedstack.com/auth/callback?code=")

	// Logout kills the session and the refresh family.
	resp = s.post("/logout", nil, nil)
	require.Equal(t, http.StatusNoContent, resp.StatusCode)
	require.Empty(t, s.refreshCookie())

	resp = s.post("/token", url.Values{"grant_type": {"refresh_token"}, "client_id": {"web"}},
		http.Header{"Cookie": {"__Host-rt_web=" + rotated}})
	require.Equal(t, http.StatusBadRequest, resp.StatusCode)
	require.Equal(t, "invalid_grant", readJSON(t, resp)["error"])

	resp = s.get("/authorize?"+dash.Encode(), nil)
	require.Equal(t, http.StatusOK, resp.StatusCode, "no session after logout: sign-in page")
}

func TestE2E_DeleteAccount(t *testing.T) {
	s := newStack(t)
	tok := s.exchange(s.signIn().Get("code"))
	access := tok["access_token"].(string)
	refresh := s.refreshCookie()

	req, _ := http.NewRequest(http.MethodDelete, s.srv.URL+"/v1/me", nil)
	req.Header.Set("Authorization", "Bearer "+access)
	resp, err := s.browser.Do(req)
	require.NoError(t, err)
	_ = resp.Body.Close()
	require.Equal(t, http.StatusNoContent, resp.StatusCode)

	me := s.get("/v1/me", http.Header{"Authorization": {"Bearer " + access}})
	require.Equal(t, http.StatusUnauthorized, me.StatusCode, "a still-valid token for a deleted user is refused")

	resp = s.post("/token", url.Values{"grant_type": {"refresh_token"}, "client_id": {"web"}},
		http.Header{"Cookie": {"__Host-rt_web=" + refresh}})
	require.Equal(t, http.StatusBadRequest, resp.StatusCode)

	var users, sessions, families int
	require.NoError(t, s.pool.QueryRow(context.Background(),
		"SELECT (SELECT count(*) FROM users), (SELECT count(*) FROM auth_sessions), (SELECT count(*) FROM refresh_token_families)").
		Scan(&users, &sessions, &families))
	require.Zero(t, users+sessions+families)

	n, err := s.app.RunJobsOnce(context.Background())
	require.NoError(t, err)
	require.Equal(t, 1, n)
	require.Len(t, s.hooks.calls, 1)
	require.True(t, strings.HasPrefix(s.hooks.calls[0], "Bearer ey"), "hook call carries a service token")
}

func TestE2E_CORSPreflightAllowsOnlyRegisteredOrigins(t *testing.T) {
	s := newStack(t)
	preflight := func(path, origin string) http.Header {
		req, _ := http.NewRequest(http.MethodOptions, s.srv.URL+path, nil)
		req.Header.Set("Origin", origin)
		req.Header.Set("Access-Control-Request-Method", "POST")
		req.Header.Set("Access-Control-Request-Headers", "content-type")
		resp, err := s.browser.Do(req)
		require.NoError(t, err)
		_ = resp.Body.Close()
		return resp.Header
	}
	for _, path := range []string{"/token", "/revoke", "/logout", "/v1/me"} {
		ok := preflight(path, "https://dashboard.sayedstack.com")
		require.Equal(t, "https://dashboard.sayedstack.com", ok.Get("Access-Control-Allow-Origin"), path)
		require.Equal(t, "true", ok.Get("Access-Control-Allow-Credentials"), path)

		bad := preflight(path, "https://evil.example")
		require.Empty(t, bad.Get("Access-Control-Allow-Origin"), path)
	}
	require.Empty(t, preflight("/authorize", siteOrigin).Get("Access-Control-Allow-Origin"), "only API endpoints are CORS-enabled")
}

func TestE2E_HealthAndReady(t *testing.T) {
	s := newStack(t)
	require.Equal(t, http.StatusOK, s.get("/health", nil).StatusCode)
	require.Equal(t, http.StatusOK, s.get("/ready", nil).StatusCode)
	require.NotEmpty(t, s.get("/health", nil).Header.Get("X-Request-ID"))
	require.Equal(t, "no-referrer", s.get("/health", nil).Header.Get("Referrer-Policy"))
}
