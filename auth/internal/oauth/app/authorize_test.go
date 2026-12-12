package app_test

import (
	"context"
	"net/url"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	oauthapp "github.com/elsayed85/sayedstack-auth/internal/oauth/app"
	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
)

func TestAuthorize_UnknownClientShowsErrorNoRedirect(t *testing.T) {
	h := newHarness(t)
	p := webParams()
	p.ClientID = "nope"
	out, err := h.authz.Authorize(context.Background(), p, "")
	require.NoError(t, err)
	require.Empty(t, out.RedirectURL)
	require.NotNil(t, out.Error)
	require.False(t, out.Error.Redirectable)
}

func TestAuthorize_WrongRedirectURIShowsErrorNoRedirect(t *testing.T) {
	h := newHarness(t)
	for _, uri := range []string{webRedir + "/", "https://SAYEDSTACK.com/auth/callback", webRedir + "?a=1", "https://sayedstack.com:8443/auth/callback", "https://evil.example/cb"} {
		p := webParams()
		p.RedirectURI = uri
		out, err := h.authz.Authorize(context.Background(), p, "")
		require.NoError(t, err)
		require.Empty(t, out.RedirectURL, uri)
		require.NotNil(t, out.Error, uri)
	}
}

func TestAuthorize_MissingPKCERedirectsInvalidRequestWithStateAndIss(t *testing.T) {
	h := newHarness(t)
	p := webParams()
	p.CodeChallenge = ""
	out, err := h.authz.Authorize(context.Background(), p, "")
	require.NoError(t, err)
	q := queryOf(t, out.RedirectURL)
	require.Equal(t, "invalid_request", q.Get("error"))
	require.NotEmpty(t, q.Get("error_description"))
	require.Equal(t, "st-1", q.Get("state"))
	require.Equal(t, issuer, q.Get("iss"))
	require.Empty(t, q.Get("code"))
}

func TestAuthorize_NoSessionShowsSignIn(t *testing.T) {
	h := newHarness(t)
	out, err := h.authz.Authorize(context.Background(), webParams(), "")
	require.NoError(t, err)
	require.NotEqual(t, uuid.Nil, out.SignInRequestID)
	require.Equal(t, "web", out.Client.ID)
	require.Empty(t, out.RedirectURL)
	require.Equal(t, []oauthapp.ProviderChoice{{ID: "github", DisplayName: "GitHub"}}, out.Providers)
}

func TestAuthorize_UnknownOrExpiredSessionShowsSignIn(t *testing.T) {
	h := newHarness(t)
	_, session := h.signIn(webParams(), h.user(domain.RoleMember))
	h.clock.Advance(domain.SessionTTL)
	for _, tok := range []string{"not-a-session", session} {
		out, err := h.authz.Authorize(context.Background(), webParams(), tok)
		require.NoError(t, err)
		require.NotEqual(t, uuid.Nil, out.SignInRequestID)
	}
}

func TestAuthorize_ValidSessionIssuesCodeImmediately(t *testing.T) {
	h := newHarness(t)
	_, session := h.signIn(webParams(), h.user(domain.RoleAdmin))

	p := webParams()
	p.ClientID, p.RedirectURI, p.State = "dashboard", dashRedir, "dash-state"
	out, err := h.authz.Authorize(context.Background(), p, session)
	require.NoError(t, err)
	q := queryOf(t, out.RedirectURL)
	require.True(t, len(q.Get("code")) >= 43)
	require.Equal(t, "dash-state", q.Get("state"))
	require.Equal(t, issuer, q.Get("iss"))
	require.Equal(t, dashRedir, out.RedirectURL[:len(dashRedir)])
}

func TestAuthorize_SessionOfDeletedUserShowsSignIn(t *testing.T) {
	h := newHarness(t)
	id := h.user(domain.RoleMember)
	_, session := h.signIn(webParams(), id)
	h.dir.mu.Lock()
	delete(h.dir.users, id)
	h.dir.mu.Unlock()
	out, err := h.authz.Authorize(context.Background(), webParams(), session)
	require.NoError(t, err)
	require.NotEqual(t, uuid.Nil, out.SignInRequestID)
}

func TestStartLogin_UnknownProvider(t *testing.T) {
	h := newHarness(t)
	out, _ := h.authz.Authorize(context.Background(), webParams(), "")
	_, _, err := h.authz.StartLogin(context.Background(), out.SignInRequestID, "google")
	require.ErrorIs(t, err, oauthapp.ErrUnknownProvider)
}

func TestStartLogin_ExpiredRequest(t *testing.T) {
	h := newHarness(t)
	out, _ := h.authz.Authorize(context.Background(), webParams(), "")
	h.clock.Advance(domain.AuthRequestTTL)
	_, _, err := h.authz.StartLogin(context.Background(), out.SignInRequestID, "github")
	require.ErrorIs(t, err, oauthapp.ErrRequestNotFound)
	_, _, err = h.authz.StartLogin(context.Background(), uuid.Must(uuid.NewV7()), "github")
	require.ErrorIs(t, err, oauthapp.ErrRequestNotFound)
}

func TestStartLogin_ReturnsProviderURLAndState(t *testing.T) {
	h := newHarness(t)
	out, _ := h.authz.Authorize(context.Background(), webParams(), "")
	redirect, state, err := h.authz.StartLogin(context.Background(), out.SignInRequestID, "github")
	require.NoError(t, err)
	require.Len(t, state, 43)
	require.Equal(t, state, queryOf(t, redirect).Get("state"))
}

func startedLogin(t *testing.T, h *harness) string {
	out, err := h.authz.Authorize(context.Background(), webParams(), "")
	require.NoError(t, err)
	_, state, err := h.authz.StartLogin(context.Background(), out.SignInRequestID, "github")
	require.NoError(t, err)
	return state
}

func TestCompleteLogin_CookieMismatchRejected(t *testing.T) {
	h := newHarness(t)
	state := startedLogin(t, h)
	id := h.user(domain.RoleMember)
	for _, cookie := range []string{"", "other-state"} {
		_, err := h.authz.CompleteLogin(context.Background(), oauthapp.CallbackInput{
			Provider: "github", State: state, CookieState: cookie, Code: "good-" + id.String(),
		})
		require.ErrorIs(t, err, oauthapp.ErrLoginStateMismatch)
	}
}

func TestCompleteLogin_CreatesSessionAndCode(t *testing.T) {
	h := newHarness(t)
	state := startedLogin(t, h)
	id := h.user(domain.RoleMember)
	done, err := h.authz.CompleteLogin(context.Background(), oauthapp.CallbackInput{
		Provider: "github", State: state, CookieState: state, Code: "good-" + id.String(),
	})
	require.NoError(t, err)
	require.Len(t, done.SessionToken, 43)
	q := queryOf(t, done.RedirectURL)
	require.NotEmpty(t, q.Get("code"))
	require.Equal(t, "st-1", q.Get("state"))
	require.Equal(t, issuer, q.Get("iss"))
	require.Len(t, h.provider.lastVerifier, 43, "our own PKCE verifier is sent to GitHub")
}

func TestCompleteLogin_ReplayedCallbackShowsError(t *testing.T) {
	h := newHarness(t)
	state := startedLogin(t, h)
	in := oauthapp.CallbackInput{Provider: "github", State: state, CookieState: state, Code: "good-" + h.user(domain.RoleMember).String()}
	_, err := h.authz.CompleteLogin(context.Background(), in)
	require.NoError(t, err)
	_, err = h.authz.CompleteLogin(context.Background(), in)
	require.ErrorIs(t, err, oauthapp.ErrRequestNotFound)
}

func TestCompleteLogin_ExpiredRequest(t *testing.T) {
	h := newHarness(t)
	state := startedLogin(t, h)
	h.clock.Advance(domain.AuthRequestTTL + time.Second)
	_, err := h.authz.CompleteLogin(context.Background(), oauthapp.CallbackInput{
		Provider: "github", State: state, CookieState: state, Code: "good-" + h.user(domain.RoleMember).String(),
	})
	require.ErrorIs(t, err, oauthapp.ErrRequestNotFound)
}

func TestCompleteLogin_ProviderDeniedRedirectsAccessDenied(t *testing.T) {
	h := newHarness(t)
	state := startedLogin(t, h)
	done, err := h.authz.CompleteLogin(context.Background(), oauthapp.CallbackInput{
		Provider: "github", State: state, CookieState: state, ProviderError: "access_denied",
	})
	require.NoError(t, err)
	require.Empty(t, done.SessionToken)
	q := queryOf(t, done.RedirectURL)
	require.Equal(t, "access_denied", q.Get("error"))
	require.Equal(t, "st-1", q.Get("state"))
	require.Equal(t, issuer, q.Get("iss"))
}

func TestCompleteLogin_ProviderFailureIsAnError(t *testing.T) {
	h := newHarness(t)
	state := startedLogin(t, h)
	_, err := h.authz.CompleteLogin(context.Background(), oauthapp.CallbackInput{
		Provider: "github", State: state, CookieState: state, Code: "bad",
	})
	require.ErrorIs(t, err, oauthapp.ErrProviderFailed)
}

func TestRedirect_PreservesRegisteredQuery(t *testing.T) {
	got := oauthapp.BuildRedirect("https://app.example/cb?tenant=a", url.Values{"code": {"c"}})
	require.Equal(t, "https://app.example/cb?code=c&tenant=a", got)
}
