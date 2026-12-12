package httpapi_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/keys"
	"github.com/elsayed85/sayedstack-auth/internal/oauth/adapters/httpapi"
	oauthapp "github.com/elsayed85/sayedstack-auth/internal/oauth/app"
	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
)

type fakeFlow struct {
	authorizeOut oauthapp.AuthorizeOutcome
	gotParams    domain.AuthorizeParams
	gotSession   string
	startURL     string
	startState   string
	startErr     error
	completeOut  oauthapp.CompleteOutcome
	completeErr  error
	gotCallback  oauthapp.CallbackInput
	gotRequestID uuid.UUID
}

func (f *fakeFlow) Authorize(_ context.Context, p domain.AuthorizeParams, session string) (oauthapp.AuthorizeOutcome, error) {
	f.gotParams, f.gotSession = p, session
	return f.authorizeOut, nil
}

func (f *fakeFlow) StartLogin(_ context.Context, id uuid.UUID, provider string) (string, string, error) {
	f.gotRequestID = id
	return f.startURL, f.startState, f.startErr
}

func (f *fakeFlow) CompleteLogin(_ context.Context, in oauthapp.CallbackInput) (oauthapp.CompleteOutcome, error) {
	f.gotCallback = in
	return f.completeOut, f.completeErr
}

func newMux(t *testing.T, flow *fakeFlow, secure bool) *http.ServeMux {
	t.Helper()
	pages, err := httpapi.NewPages("https://sayedstack.com")
	require.NoError(t, err)
	mux := http.NewServeMux()
	httpapi.NewAuthorizeHandlers(flow, httpapi.Cookies{Secure: secure}, pages).Register(mux)
	return mux
}

func serve(mux http.Handler, req *http.Request) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func cookie(rec *httptest.ResponseRecorder, name string) *http.Cookie {
	for _, c := range rec.Result().Cookies() {
		if c.Name == name {
			return c
		}
	}
	return nil
}

const authorizeQuery = "/authorize?client_id=web&redirect_uri=https%3A%2F%2Fsayedstack.com%2Fauth%2Fcallback&response_type=code&code_challenge=abc&code_challenge_method=S256&state=s&scope=account&resource=https%3A%2F%2Fapi.sayedstack.com"

func TestAuthorize_PassesParamsAndSessionCookie(t *testing.T) {
	flow := &fakeFlow{authorizeOut: oauthapp.AuthorizeOutcome{RedirectURL: "https://sayedstack.com/auth/callback?code=c"}}
	req := httptest.NewRequest(http.MethodGet, authorizeQuery, nil)
	req.AddCookie(&http.Cookie{Name: "__Host-auth_session", Value: "sess"})
	rec := serve(newMux(t, flow, true), req)

	require.Equal(t, http.StatusFound, rec.Code)
	require.Equal(t, "https://sayedstack.com/auth/callback?code=c", rec.Header().Get("Location"))
	require.Equal(t, "sess", flow.gotSession)
	require.Equal(t, domain.AuthorizeParams{
		ClientID: "web", RedirectURI: "https://sayedstack.com/auth/callback", ResponseType: "code",
		CodeChallenge: "abc", CodeChallengeMethod: "S256", State: "s", Scope: "account", Resource: "https://api.sayedstack.com",
	}, flow.gotParams)
	require.Equal(t, "no-store", rec.Header().Get("Cache-Control"))
}

func TestAuthorize_DuplicateParameterShowsErrorPage(t *testing.T) {
	flow := &fakeFlow{}
	rec := serve(newMux(t, flow, true), httptest.NewRequest(http.MethodGet, authorizeQuery+"&redirect_uri=https%3A%2F%2Fevil.example", nil))
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Empty(t, rec.Header().Get("Location"))
	require.Empty(t, flow.gotParams.ClientID, "flow must not run")
}

func TestAuthorize_SignInPage(t *testing.T) {
	id := uuid.Must(uuid.NewV7())
	flow := &fakeFlow{authorizeOut: oauthapp.AuthorizeOutcome{
		SignInRequestID: id, Client: domain.Client{ID: "web", Name: "sayedstack.com"},
		Providers: []oauthapp.ProviderChoice{{ID: "github", DisplayName: "GitHub"}, {ID: "gitlab", DisplayName: "GitLab"}},
	}}
	rec := serve(newMux(t, flow, true), httptest.NewRequest(http.MethodGet, authorizeQuery, nil))
	require.Equal(t, http.StatusOK, rec.Code)
	body := rec.Body.String()
	require.Contains(t, body, "sayedstack.com")
	require.Contains(t, body, `href="/login/github?request=`+id.String()+`"`)
	require.Contains(t, body, `href="/login/gitlab?request=`+id.String()+`"`)
	require.Contains(t, body, "Continue with GitLab")
	require.Contains(t, body, "No access to your GitHub repositories.", "per-provider note")
	require.Equal(t, 1, strings.Count(body, "<svg"), "only GitHub has an icon")
	require.Contains(t, body, ">Back to sayedstack.com</a>")
	require.Equal(t, "text/html; charset=utf-8", rec.Header().Get("Content-Type"))
	csp := rec.Header().Get("Content-Security-Policy")
	require.Contains(t, csp, "default-src 'none'")
	require.Contains(t, csp, "frame-ancestors 'none'")
	require.Equal(t, "no-store", rec.Header().Get("Cache-Control"))
}

func TestAuthorize_ErrorPageEscapesAndDoesNotRedirect(t *testing.T) {
	flow := &fakeFlow{authorizeOut: oauthapp.AuthorizeOutcome{Error: &domain.AuthorizeError{Code: "invalid_request", Description: "<script>x</script>"}}}
	rec := serve(newMux(t, flow, true), httptest.NewRequest(http.MethodGet, authorizeQuery, nil))
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Empty(t, rec.Header().Get("Location"))
	require.NotContains(t, rec.Body.String(), "<script>x</script>")
}

func TestLogin_SetsBindingCookieAndRedirects(t *testing.T) {
	id := uuid.Must(uuid.NewV7())
	flow := &fakeFlow{startURL: "https://github.com/login/oauth/authorize?state=st", startState: "st"}
	rec := serve(newMux(t, flow, true), httptest.NewRequest(http.MethodGet, "/login/github?request="+id.String(), nil))
	require.Equal(t, http.StatusFound, rec.Code)
	require.Equal(t, flow.startURL, rec.Header().Get("Location"))
	require.Equal(t, id, flow.gotRequestID)
	c := cookie(rec, secureLogin("st"))
	require.NotNil(t, c)
	require.True(t, strings.HasPrefix(c.Name, "__Host-auth_login_"))
	require.Equal(t, "st", c.Value)
	require.True(t, c.HttpOnly)
	require.True(t, c.Secure)
	require.Equal(t, "/", c.Path)
	require.Equal(t, http.SameSiteLaxMode, c.SameSite)
	require.Equal(t, 600, c.MaxAge)
}

func TestLogin_BadRequestIDAndExpiredRequest(t *testing.T) {
	flow := &fakeFlow{startErr: oauthapp.ErrRequestNotFound}
	mux := newMux(t, flow, true)
	require.Equal(t, http.StatusBadRequest, serve(mux, httptest.NewRequest(http.MethodGet, "/login/github?request=nope", nil)).Code)
	rec := serve(mux, httptest.NewRequest(http.MethodGet, "/login/github?request="+uuid.NewString(), nil))
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "expired")
}

func TestLogin_UnknownProvider404(t *testing.T) {
	flow := &fakeFlow{startErr: oauthapp.ErrUnknownProvider}
	rec := serve(newMux(t, flow, true), httptest.NewRequest(http.MethodGet, "/login/google?request="+uuid.NewString(), nil))
	require.Equal(t, http.StatusNotFound, rec.Code)
}

func TestCallback_SetsSessionClearsLoginAndRedirects(t *testing.T) {
	flow := &fakeFlow{completeOut: oauthapp.CompleteOutcome{RedirectURL: "https://sayedstack.com/auth/callback?code=c", SessionToken: "sess-tok"}}
	req := httptest.NewRequest(http.MethodGet, "/callback/github?code=gh-code&state=st", nil)
	req.AddCookie(&http.Cookie{Name: secureLogin("st"), Value: "st"})
	rec := serve(newMux(t, flow, true), req)

	require.Equal(t, http.StatusFound, rec.Code)
	require.Equal(t, oauthapp.CallbackInput{Provider: "github", State: "st", CookieState: "st", Code: "gh-code"}, flow.gotCallback)
	sess := cookie(rec, "__Host-auth_session")
	require.NotNil(t, sess)
	require.Equal(t, "sess-tok", sess.Value)
	require.True(t, sess.HttpOnly && sess.Secure)
	require.Equal(t, int(domain.SessionTTL.Seconds()), sess.MaxAge)
	login := cookie(rec, secureLogin("st"))
	require.NotNil(t, login)
	require.Equal(t, -1, login.MaxAge, "binding cookie is cleared")
}

func TestCallback_ProviderErrorPassedThrough(t *testing.T) {
	flow := &fakeFlow{completeOut: oauthapp.CompleteOutcome{RedirectURL: "https://sayedstack.com/auth/callback?error=access_denied"}}
	req := httptest.NewRequest(http.MethodGet, "/callback/github?error=access_denied&state=st", nil)
	req.AddCookie(&http.Cookie{Name: secureLogin("st"), Value: "st"})
	rec := serve(newMux(t, flow, true), req)
	require.Equal(t, http.StatusFound, rec.Code)
	require.Equal(t, "access_denied", flow.gotCallback.ProviderError)
	require.Nil(t, cookie(rec, "__Host-auth_session"))
}

func TestCallback_Errors(t *testing.T) {
	cases := map[error]int{
		oauthapp.ErrLoginStateMismatch: http.StatusBadRequest,
		oauthapp.ErrRequestNotFound:    http.StatusBadRequest,
		oauthapp.ErrProviderFailed:     http.StatusBadGateway,
		oauthapp.ErrUnknownProvider:    http.StatusNotFound,
		context.DeadlineExceeded:       http.StatusInternalServerError,
	}
	for err, status := range cases {
		flow := &fakeFlow{completeErr: err}
		rec := serve(newMux(t, flow, true), httptest.NewRequest(http.MethodGet, "/callback/github?code=c&state=s", nil))
		require.Equal(t, status, rec.Code, err.Error())
		require.Empty(t, rec.Header().Get("Location"))
		require.Nil(t, cookie(rec, "__Host-auth_session"))
	}
}

func TestCookies_InsecureModeDropsPrefixAndSecure(t *testing.T) {
	flow := &fakeFlow{startURL: "https://github.com/x", startState: "st"}
	rec := serve(newMux(t, flow, false), httptest.NewRequest(http.MethodGet, "/login/github?request="+uuid.NewString(), nil))
	c := cookie(rec, httpapi.Cookies{Secure: false}.LoginName("st"))
	require.NotNil(t, c)
	require.True(t, strings.HasPrefix(c.Name, "auth_login_"))
	require.False(t, c.Secure)
}

func secureLogin(state string) string { return httpapi.Cookies{Secure: true}.LoginName(state) }

// Two sign-ins started in different tabs keep separate binding cookies, so
// finishing one does not break the other.
func TestCallback_ConcurrentSignInsUseTheirOwnCookie(t *testing.T) {
	flow := &fakeFlow{completeOut: oauthapp.CompleteOutcome{RedirectURL: "https://sayedstack.com/auth/callback?code=c"}}
	req := httptest.NewRequest(http.MethodGet, "/callback/github?code=gh&state=first", nil)
	req.AddCookie(&http.Cookie{Name: secureLogin("first"), Value: "first"})
	req.AddCookie(&http.Cookie{Name: secureLogin("second"), Value: "second"})
	rec := serve(newMux(t, flow, true), req)
	require.Equal(t, http.StatusFound, rec.Code)
	require.Equal(t, "first", flow.gotCallback.CookieState)
	require.NotEqual(t, secureLogin("first"), secureLogin("second"))
}

func TestStatic_ServesCSS(t *testing.T) {
	rec := serve(newMux(t, &fakeFlow{}, true), httptest.NewRequest(http.MethodGet, "/static/auth.css", nil))
	require.Equal(t, http.StatusOK, rec.Code)
	require.True(t, strings.HasPrefix(rec.Header().Get("Content-Type"), "text/css"))
}

func TestDiscovery_MetadataMatchesRFC8414(t *testing.T) {
	pemBytes, err := keys.Generate()
	require.NoError(t, err)
	k, err := keys.Parse(pemBytes)
	require.NoError(t, err)
	mux := http.NewServeMux()
	httpapi.NewDiscoveryHandlers("https://auth.sayedstack.com", keys.NewSet(k, nil)).Register(mux)

	rec := serve(mux, httptest.NewRequest(http.MethodGet, "/.well-known/oauth-authorization-server", nil))
	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, "public, max-age=300", rec.Header().Get("Cache-Control"))
	var md map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &md))
	require.Equal(t, "https://auth.sayedstack.com", md["issuer"])
	require.Equal(t, "https://auth.sayedstack.com/authorize", md["authorization_endpoint"])
	require.Equal(t, "https://auth.sayedstack.com/token", md["token_endpoint"])
	require.Equal(t, "https://auth.sayedstack.com/revoke", md["revocation_endpoint"])
	require.Equal(t, "https://auth.sayedstack.com/jwks.json", md["jwks_uri"])
	require.Equal(t, []any{"code"}, md["response_types_supported"])
	require.Equal(t, []any{"authorization_code", "refresh_token"}, md["grant_types_supported"])
	require.Equal(t, []any{"S256"}, md["code_challenge_methods_supported"])
	require.Equal(t, []any{"none"}, md["token_endpoint_auth_methods_supported"])
	require.Equal(t, []any{"none"}, md["revocation_endpoint_auth_methods_supported"])
	require.Equal(t, true, md["authorization_response_iss_parameter_supported"])
	require.ElementsMatch(t, []any{"account", "ask:admin", "content:admin", "questions:write", "votes:write"}, md["scopes_supported"])

	rec = serve(mux, httptest.NewRequest(http.MethodGet, "/jwks.json", nil))
	require.Equal(t, http.StatusOK, rec.Code)
	require.Contains(t, rec.Body.String(), k.KID())
	require.Equal(t, "public, max-age=300", rec.Header().Get("Cache-Control"))
}
