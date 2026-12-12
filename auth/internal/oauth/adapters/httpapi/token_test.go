package httpapi_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/oauth/adapters/clientsfile"
	"github.com/elsayed85/sayedstack-auth/internal/oauth/adapters/httpapi"
	oauthapp "github.com/elsayed85/sayedstack-auth/internal/oauth/app"
	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
	"github.com/elsayed85/sayedstack-auth/internal/platform/clock"
)

var t0 = time.Date(2026, 12, 5, 12, 0, 0, 0, time.UTC)

type fakeTokens struct {
	exchangeIn    oauthapp.ExchangeInput
	refreshClient string
	refreshToken  string
	result        oauthapp.TokenResult
	err           error
	revoked       []string
	loggedOut     string
}

func (f *fakeTokens) ExchangeCode(_ context.Context, in oauthapp.ExchangeInput) (oauthapp.TokenResult, error) {
	f.exchangeIn = in
	return f.result, f.err
}

func (f *fakeTokens) Refresh(_ context.Context, clientID, tok string) (oauthapp.TokenResult, error) {
	f.refreshClient, f.refreshToken = clientID, tok
	return f.result, f.err
}

func (f *fakeTokens) Revoke(_ context.Context, clientID, tok string) error {
	f.revoked = append(f.revoked, clientID+":"+tok)
	return f.err
}

func (f *fakeTokens) Logout(_ context.Context, session string) error {
	f.loggedOut = session
	return nil
}

func tokenMux(t *testing.T, tokens *fakeTokens) http.Handler {
	t.Helper()
	reg, err := clientsfile.Load("../../../../config/clients.production.json")
	require.NoError(t, err)
	mux := http.NewServeMux()
	httpapi.NewTokenHandlers(tokens, reg, httpapi.Cookies{Secure: true}, clock.NewFake(t0)).Register(mux)
	return mux
}

func okResult() oauthapp.TokenResult {
	web := domain.Client{ID: "web", AllowedOrigins: []string{"https://sayedstack.com"}}
	return oauthapp.TokenResult{
		Client: web, AccessToken: "at", ExpiresIn: 600, Scope: domain.ParseScopes("account votes:write"),
		RefreshToken: "rt-new", RefreshExpiresAt: t0.Add(30 * 24 * time.Hour),
	}
}

func postForm(path, origin string, form url.Values) *http.Request {
	req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	if origin != "" {
		req.Header.Set("Origin", origin)
	}
	return req
}

func codeForm() url.Values {
	return url.Values{"grant_type": {"authorization_code"}, "client_id": {"web"}, "code": {"c"},
		"redirect_uri": {"https://sayedstack.com/auth/callback"}, "code_verifier": {"v"}}
}

func TestToken_CodeGrantSetsHostPrefixedCookieAndNoStore(t *testing.T) {
	tokens := &fakeTokens{result: okResult()}
	rec := serve(tokenMux(t, tokens), postForm("/token", "https://sayedstack.com", codeForm()))

	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, oauthapp.ExchangeInput{ClientID: "web", Code: "c", RedirectURI: "https://sayedstack.com/auth/callback", Verifier: "v"}, tokens.exchangeIn)
	require.Equal(t, "no-store", rec.Header().Get("Cache-Control"))
	var body map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, map[string]any{"access_token": "at", "token_type": "Bearer", "expires_in": float64(600), "scope": "account votes:write"}, body,
		"browser clients never see the refresh token")

	c := cookie(rec, "__Host-rt_web")
	require.NotNil(t, c)
	require.Equal(t, "rt-new", c.Value)
	require.True(t, c.HttpOnly && c.Secure)
	require.Equal(t, "/", c.Path)
	require.Equal(t, http.SameSiteLaxMode, c.SameSite)
	require.Equal(t, int((30 * 24 * time.Hour).Seconds()), c.MaxAge)
}

func TestToken_RequiresAllowedOrigin(t *testing.T) {
	for _, origin := range []string{"", "https://evil.example", "https://dashboard.sayedstack.com", "null"} {
		tokens := &fakeTokens{result: okResult()}
		rec := serve(tokenMux(t, tokens), postForm("/token", origin, codeForm()))
		require.Equal(t, http.StatusForbidden, rec.Code, origin)
		require.Empty(t, tokens.exchangeIn.Code, "flow must not run for origin %q", origin)
		require.Contains(t, rec.Body.String(), "invalid_request")
	}
}

func TestToken_RefreshReadsClientCookie(t *testing.T) {
	tokens := &fakeTokens{result: okResult()}
	req := postForm("/token", "https://sayedstack.com", url.Values{"grant_type": {"refresh_token"}, "client_id": {"web"}, "refresh_token": {"from-body"}})
	req.AddCookie(&http.Cookie{Name: "__Host-rt_web", Value: "from-cookie"})
	rec := serve(tokenMux(t, tokens), req)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, "web", tokens.refreshClient)
	require.Equal(t, "from-cookie", tokens.refreshToken, "browser clients use the cookie only")
	require.Equal(t, "rt-new", cookie(rec, "__Host-rt_web").Value)
}

func TestToken_InvalidGrantOnRefreshClearsCookie(t *testing.T) {
	tokens := &fakeTokens{err: domain.NewOAuthError("invalid_grant", "expired")}
	req := postForm("/token", "https://sayedstack.com", url.Values{"grant_type": {"refresh_token"}, "client_id": {"web"}})
	req.AddCookie(&http.Cookie{Name: "__Host-rt_web", Value: "old"})
	rec := serve(tokenMux(t, tokens), req)
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.JSONEq(t, `{"error":"invalid_grant","error_description":"expired"}`, rec.Body.String())
	require.Equal(t, -1, cookie(rec, "__Host-rt_web").MaxAge)
}

func TestToken_Errors(t *testing.T) {
	cases := []struct {
		name   string
		form   url.Values
		err    error
		status int
		code   string
	}{
		{"unknown client", url.Values{"grant_type": {"authorization_code"}, "client_id": {"nope"}}, nil, 401, "invalid_client"},
		{"missing client", url.Values{"grant_type": {"authorization_code"}}, nil, 401, "invalid_client"},
		{"bad grant type", url.Values{"grant_type": {"password"}, "client_id": {"web"}}, nil, 400, "unsupported_grant_type"},
		{"flow error", codeForm(), domain.NewOAuthError("invalid_grant", "nope"), 400, "invalid_grant"},
		{"server error", codeForm(), errors.New("db down"), 500, "server_error"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := serve(tokenMux(t, &fakeTokens{err: tc.err}), postForm("/token", "https://sayedstack.com", tc.form))
			require.Equal(t, tc.status, rec.Code)
			var body map[string]string
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			require.Equal(t, tc.code, body["error"])
			require.NotContains(t, rec.Body.String(), "db down")
		})
	}
}

func TestToken_RejectsNonFormBodyAndRepeatedParams(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "/token", strings.NewReader(`{"grant_type":"authorization_code"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Origin", "https://sayedstack.com")
	require.Equal(t, http.StatusBadRequest, serve(tokenMux(t, &fakeTokens{}), req).Code)

	form := codeForm()
	form.Add("code", "second")
	rec := serve(tokenMux(t, &fakeTokens{result: okResult()}), postForm("/token", "https://sayedstack.com", form))
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "invalid_request")
}

func TestRevoke_UsesCookieWhenNoTokenParamAndClears(t *testing.T) {
	tokens := &fakeTokens{}
	req := postForm("/revoke", "https://sayedstack.com", url.Values{"client_id": {"web"}})
	req.AddCookie(&http.Cookie{Name: "__Host-rt_web", Value: "cookie-tok"})
	rec := serve(tokenMux(t, tokens), req)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, []string{"web:cookie-tok"}, tokens.revoked)
	require.Equal(t, -1, cookie(rec, "__Host-rt_web").MaxAge)

	tokens = &fakeTokens{}
	rec = serve(tokenMux(t, tokens), postForm("/revoke", "https://sayedstack.com", url.Values{"client_id": {"web"}, "token": {"param-tok"}}))
	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, []string{"web:param-tok"}, tokens.revoked)
}

func TestRevoke_RequiresAllowedOrigin(t *testing.T) {
	tokens := &fakeTokens{}
	rec := serve(tokenMux(t, tokens), postForm("/revoke", "https://evil.example", url.Values{"client_id": {"web"}, "token": {"x"}}))
	require.Equal(t, http.StatusForbidden, rec.Code)
	require.Empty(t, tokens.revoked)
}

func TestLogout_ClearsEverythingAndRevokesCookieTokens(t *testing.T) {
	tokens := &fakeTokens{}
	req := postForm("/logout", "https://dashboard.sayedstack.com", url.Values{})
	req.AddCookie(&http.Cookie{Name: "__Host-auth_session", Value: "sess"})
	req.AddCookie(&http.Cookie{Name: "__Host-rt_web", Value: "w"})
	req.AddCookie(&http.Cookie{Name: "__Host-rt_dashboard", Value: "d"})
	rec := serve(tokenMux(t, tokens), req)

	require.Equal(t, http.StatusNoContent, rec.Code)
	require.Equal(t, "sess", tokens.loggedOut)
	require.ElementsMatch(t, []string{"web:w", "dashboard:d"}, tokens.revoked)
	for _, name := range []string{"__Host-auth_session", "__Host-rt_web", "__Host-rt_dashboard"} {
		require.Equal(t, -1, cookie(rec, name).MaxAge, name)
	}
}

func TestLogout_RequiresRegisteredOrigin(t *testing.T) {
	tokens := &fakeTokens{}
	req := postForm("/logout", "https://evil.example", url.Values{})
	req.AddCookie(&http.Cookie{Name: "__Host-auth_session", Value: "sess"})
	rec := serve(tokenMux(t, tokens), req)
	require.Equal(t, http.StatusForbidden, rec.Code)
	require.Empty(t, tokens.loggedOut)
}
