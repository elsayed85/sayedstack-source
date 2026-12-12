package app_test

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	oauthapp "github.com/elsayed85/sayedstack-auth/internal/oauth/app"
	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
)

func requireOAuthError(t *testing.T, err error, code string) {
	t.Helper()
	var oe *domain.OAuthError
	require.ErrorAs(t, err, &oe)
	require.Equal(t, code, oe.Code)
}

func dashParams() domain.AuthorizeParams {
	p := webParams()
	p.ClientID, p.RedirectURI = "dashboard", dashRedir
	return p
}

func TestExchange_IssuesBothAudiencesAndGrantedScopes(t *testing.T) {
	h := newHarness(t)
	admin := h.user(domain.RoleAdmin)

	res := h.exchange(dashParams(), admin)
	c := h.claims(res.AccessToken)
	require.Equal(t, []string{apiAud, issuer}, c.Audience)
	require.Equal(t, "account ask:admin content:admin questions:write votes:write", c.Scope)
	require.Equal(t, admin.String(), c.Subject)
	require.Equal(t, "dashboard", c.ClientID)
	require.Equal(t, "admin", c.Role)
	require.Equal(t, "ada", c.Login)
	require.Equal(t, t0.Add(10*time.Minute), c.Expiry)
	require.Equal(t, 600, res.ExpiresIn)
	require.Len(t, res.RefreshToken, 43)
	require.Equal(t, t0.Add(domain.RefreshTokenTTL), res.RefreshExpiresAt)

	web := h.exchange(webParams(), admin)
	require.Equal(t, "account questions:write votes:write", h.claims(web.AccessToken).Scope, "web never carries content:admin")
}

func TestExchange_MemberOnDashboardGetsNoContentAdmin(t *testing.T) {
	h := newHarness(t)
	res := h.exchange(dashParams(), h.user(domain.RoleMember))
	require.Equal(t, "account questions:write votes:write", res.Scope.String())
}

func TestExchange_PKCEFailure(t *testing.T) {
	h := newHarness(t)
	code, _ := h.signIn(webParams(), h.user(domain.RoleMember))
	_, err := h.tokens.ExchangeCode(context.Background(), oauthapp.ExchangeInput{
		ClientID: "web", Code: code, RedirectURI: webRedir, Verifier: "wrong-verifier-wrong-verifier-wrong-verifier",
	})
	requireOAuthError(t, err, "invalid_grant")
	_, err = h.tokens.ExchangeCode(context.Background(), oauthapp.ExchangeInput{ClientID: "web", Code: code, RedirectURI: webRedir})
	requireOAuthError(t, err, "invalid_grant")
}

func TestExchange_WrongRedirectURI(t *testing.T) {
	h := newHarness(t)
	code, _ := h.signIn(webParams(), h.user(domain.RoleMember))
	_, err := h.tokens.ExchangeCode(context.Background(), oauthapp.ExchangeInput{
		ClientID: "web", Code: code, RedirectURI: webRedir + "/", Verifier: verifier,
	})
	requireOAuthError(t, err, "invalid_grant")
}

func TestExchange_WrongClient(t *testing.T) {
	h := newHarness(t)
	code, _ := h.signIn(webParams(), h.user(domain.RoleMember))
	_, err := h.tokens.ExchangeCode(context.Background(), oauthapp.ExchangeInput{
		ClientID: "dashboard", Code: code, RedirectURI: webRedir, Verifier: verifier,
	})
	requireOAuthError(t, err, "invalid_grant")
	_, err = h.tokens.ExchangeCode(context.Background(), oauthapp.ExchangeInput{ClientID: "nope", Code: code, RedirectURI: webRedir, Verifier: verifier})
	requireOAuthError(t, err, "invalid_client")
}

func TestExchange_UnknownCode(t *testing.T) {
	h := newHarness(t)
	_, err := h.tokens.ExchangeCode(context.Background(), oauthapp.ExchangeInput{ClientID: "web", Code: "nope", RedirectURI: webRedir, Verifier: verifier})
	requireOAuthError(t, err, "invalid_grant")
	_, err = h.tokens.ExchangeCode(context.Background(), oauthapp.ExchangeInput{ClientID: "web", RedirectURI: webRedir, Verifier: verifier})
	requireOAuthError(t, err, "invalid_request")
}

func TestExchange_ExpiredCode(t *testing.T) {
	h := newHarness(t)
	code, _ := h.signIn(webParams(), h.user(domain.RoleMember))
	h.clock.Advance(61 * time.Second)
	_, err := h.tokens.ExchangeCode(context.Background(), oauthapp.ExchangeInput{ClientID: "web", Code: code, RedirectURI: webRedir, Verifier: verifier})
	requireOAuthError(t, err, "invalid_grant")
}

func TestExchange_CodeReuseRevokesFamily(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	code, _ := h.signIn(webParams(), h.user(domain.RoleMember))
	in := oauthapp.ExchangeInput{ClientID: "web", Code: code, RedirectURI: webRedir, Verifier: verifier}
	first, err := h.tokens.ExchangeCode(ctx, in)
	require.NoError(t, err)

	_, err = h.tokens.ExchangeCode(ctx, in)
	requireOAuthError(t, err, "invalid_grant")

	_, err = h.tokens.Refresh(ctx, "web", first.RefreshToken)
	requireOAuthError(t, err, "invalid_grant")
}

func TestExchange_DeletedUser(t *testing.T) {
	h := newHarness(t)
	id := h.user(domain.RoleMember)
	code, _ := h.signIn(webParams(), id)
	h.dir.mu.Lock()
	delete(h.dir.users, id)
	h.dir.mu.Unlock()
	_, err := h.tokens.ExchangeCode(context.Background(), oauthapp.ExchangeInput{ClientID: "web", Code: code, RedirectURI: webRedir, Verifier: verifier})
	requireOAuthError(t, err, "invalid_grant")
}

func TestRefresh_RotatesAndOldTokenStopsAfterGrace(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	first := h.exchange(webParams(), h.user(domain.RoleMember))
	h.clock.Advance(5 * time.Minute)

	second, err := h.tokens.Refresh(ctx, "web", first.RefreshToken)
	require.NoError(t, err)
	require.NotEqual(t, first.RefreshToken, second.RefreshToken)
	require.Equal(t, h.claims(first.AccessToken).Subject, h.claims(second.AccessToken).Subject)
	require.Equal(t, h.clock.Now().Add(domain.RefreshTokenTTL), second.RefreshExpiresAt)

	third, err := h.tokens.Refresh(ctx, "web", second.RefreshToken)
	require.NoError(t, err)
	require.NotEqual(t, second.RefreshToken, third.RefreshToken)
}

func TestRefresh_ConcurrentInsideGraceGetSameSuccessor(t *testing.T) {
	h := newHarness(t)
	first := h.exchange(webParams(), h.user(domain.RoleMember))

	const n = 10
	results := make(chan string, n)
	errs := make(chan error, n)
	var wg sync.WaitGroup
	for range n {
		wg.Add(1)
		go func() {
			defer wg.Done()
			res, err := h.tokens.Refresh(context.Background(), "web", first.RefreshToken)
			if err != nil {
				errs <- err
				return
			}
			results <- res.RefreshToken
		}()
	}
	wg.Wait()
	close(results)
	close(errs)
	for err := range errs {
		require.NoError(t, err)
	}
	distinct := map[string]bool{}
	for r := range results {
		distinct[r] = true
	}
	require.Len(t, distinct, 1, "every racer receives the same successor")
}

func TestRefresh_ReplayAtGraceBoundaryGetsSameSuccessor(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	first := h.exchange(webParams(), h.user(domain.RoleMember))
	a, err := h.tokens.Refresh(ctx, "web", first.RefreshToken)
	require.NoError(t, err)
	h.clock.Advance(domain.RefreshGrace)
	b, err := h.tokens.Refresh(ctx, "web", first.RefreshToken)
	require.NoError(t, err)
	require.Equal(t, a.RefreshToken, b.RefreshToken)
}

func TestRefresh_ReuseAfterWindowRevokesFamily(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	first := h.exchange(webParams(), h.user(domain.RoleMember))
	second, err := h.tokens.Refresh(ctx, "web", first.RefreshToken)
	require.NoError(t, err)

	h.clock.Advance(domain.RefreshGrace + time.Second)
	_, err = h.tokens.Refresh(ctx, "web", first.RefreshToken)
	requireOAuthError(t, err, "invalid_grant")

	_, err = h.tokens.Refresh(ctx, "web", second.RefreshToken)
	requireOAuthError(t, err, "invalid_grant")
}

func TestRefresh_ExpiredIsInvalidWithoutRevoking(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	id := h.user(domain.RoleMember)
	first := h.exchange(webParams(), id)
	h.clock.Advance(domain.RefreshTokenTTL)
	_, err := h.tokens.Refresh(ctx, "web", first.RefreshToken)
	requireOAuthError(t, err, "invalid_grant")

	var revoked int
	require.NoError(t, h.pool.QueryRow(ctx, "SELECT count(*) FROM refresh_token_families WHERE revoked_at IS NOT NULL").Scan(&revoked))
	require.Zero(t, revoked)
}

func TestRefresh_FamilyHardCap(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	res := h.exchange(webParams(), h.user(domain.RoleMember))
	var err error
	for elapsed := time.Duration(0); elapsed+29*24*time.Hour < domain.FamilyMaxAge; elapsed += 29 * 24 * time.Hour {
		h.clock.Advance(29 * 24 * time.Hour)
		res, err = h.tokens.Refresh(ctx, "web", res.RefreshToken)
		require.NoError(t, err)
	}
	require.False(t, res.RefreshExpiresAt.After(t0.Add(domain.FamilyMaxAge)))
	h.clock.Advance(29 * 24 * time.Hour)
	_, err = h.tokens.Refresh(ctx, "web", res.RefreshToken)
	requireOAuthError(t, err, "invalid_grant")
}

func TestRefresh_WrongClientRejected(t *testing.T) {
	h := newHarness(t)
	first := h.exchange(webParams(), h.user(domain.RoleMember))
	_, err := h.tokens.Refresh(context.Background(), "dashboard", first.RefreshToken)
	requireOAuthError(t, err, "invalid_grant")
	_, err = h.tokens.Refresh(context.Background(), "web", first.RefreshToken)
	require.NoError(t, err, "a wrong-client attempt does not burn the token")
}

func TestRefresh_UnknownTokenAndMissingToken(t *testing.T) {
	h := newHarness(t)
	_, err := h.tokens.Refresh(context.Background(), "web", "nope")
	requireOAuthError(t, err, "invalid_grant")
	_, err = h.tokens.Refresh(context.Background(), "web", "")
	requireOAuthError(t, err, "invalid_grant")
}

func TestRefresh_PicksUpRoleChange(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	id := h.user(domain.RoleAdmin)
	first := h.exchange(dashParams(), id)
	require.True(t, first.Scope.Contains(domain.ScopeContentAdmin))

	h.setRole(id, domain.RoleMember)
	second, err := h.tokens.Refresh(ctx, "dashboard", first.RefreshToken)
	require.NoError(t, err)
	require.False(t, second.Scope.Contains(domain.ScopeContentAdmin))
	require.Equal(t, "member", h.claims(second.AccessToken).Role)
}

func TestRefresh_DeletedUserRejected(t *testing.T) {
	h := newHarness(t)
	id := h.user(domain.RoleMember)
	first := h.exchange(webParams(), id)
	h.dir.mu.Lock()
	delete(h.dir.users, id)
	h.dir.mu.Unlock()
	_, err := h.tokens.Refresh(context.Background(), "web", first.RefreshToken)
	requireOAuthError(t, err, "invalid_grant")
}

func TestRevoke_KillsFamily(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	first := h.exchange(webParams(), h.user(domain.RoleMember))
	second, err := h.tokens.Refresh(ctx, "web", first.RefreshToken)
	require.NoError(t, err)
	require.NoError(t, h.tokens.Revoke(ctx, "web", second.RefreshToken))
	_, err = h.tokens.Refresh(ctx, "web", second.RefreshToken)
	requireOAuthError(t, err, "invalid_grant")
}

func TestRevoke_UnknownOrForeignTokenIsNoError(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	require.NoError(t, h.tokens.Revoke(ctx, "web", "nope"))
	require.NoError(t, h.tokens.Revoke(ctx, "web", ""))
	first := h.exchange(webParams(), h.user(domain.RoleMember))
	require.NoError(t, h.tokens.Revoke(ctx, "dashboard", first.RefreshToken))
	_, err := h.tokens.Refresh(ctx, "web", first.RefreshToken)
	require.NoError(t, err, "another client cannot revoke this client's token")
}

func TestLogout_RevokesSessionFamiliesAndSession(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	id := h.user(domain.RoleAdmin)
	code, session := h.signIn(webParams(), id)
	web, err := h.tokens.ExchangeCode(ctx, oauthapp.ExchangeInput{ClientID: "web", Code: code, RedirectURI: webRedir, Verifier: verifier})
	require.NoError(t, err)

	out, err := h.authz.Authorize(ctx, dashParams(), session)
	require.NoError(t, err)
	dash, err := h.tokens.ExchangeCode(ctx, oauthapp.ExchangeInput{ClientID: "dashboard", Code: queryOf(t, out.RedirectURL).Get("code"), RedirectURI: dashRedir, Verifier: verifier})
	require.NoError(t, err)

	require.NoError(t, h.tokens.Logout(ctx, session))

	for client, tok := range map[string]string{"web": web.RefreshToken, "dashboard": dash.RefreshToken} {
		_, err := h.tokens.Refresh(ctx, client, tok)
		requireOAuthError(t, err, "invalid_grant")
	}
	again, err := h.authz.Authorize(ctx, webParams(), session)
	require.NoError(t, err)
	require.NotEqual(t, uuid.Nil, again.SignInRequestID, "the session is gone")
	require.NoError(t, h.tokens.Logout(ctx, session), "logging out twice is fine")
	require.NoError(t, h.tokens.Logout(ctx, ""))
}

func TestSuccessor_DeterministicAndKeyed(t *testing.T) {
	k1, k2 := []byte("0123456789abcdef0123456789abcdef"), []byte("fedcba9876543210fedcba9876543210")
	require.Equal(t, oauthapp.Successor(k1, "parent"), oauthapp.Successor(k1, "parent"))
	require.NotEqual(t, oauthapp.Successor(k1, "parent"), oauthapp.Successor(k1, "parent2"))
	require.NotEqual(t, oauthapp.Successor(k1, "parent"), oauthapp.Successor(k2, "parent"))
	require.Len(t, oauthapp.Successor(k1, "parent"), 43)
}

func TestLogout_CodeIssuedBeforeLogoutCannotBeRedeemed(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	code, session := h.signIn(webParams(), h.user(domain.RoleMember))
	require.NoError(t, h.tokens.Logout(ctx, session))

	_, err := h.tokens.ExchangeCode(ctx, oauthapp.ExchangeInput{ClientID: "web", Code: code, RedirectURI: webRedir, Verifier: verifier})
	requireOAuthError(t, err, "invalid_grant")
}

// A code redeemed while the same browser logs out must never leave a live
// refresh token behind, whichever transaction wins.
func TestLogout_RacingCodeExchangeLeavesNoLiveFamily(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	id := h.user(domain.RoleMember)
	for range 15 {
		code, session := h.signIn(webParams(), id)
		var wg sync.WaitGroup
		var res oauthapp.TokenResult
		var exErr, outErr error
		wg.Add(2)
		go func() {
			defer wg.Done()
			res, exErr = h.tokens.ExchangeCode(ctx, oauthapp.ExchangeInput{ClientID: "web", Code: code, RedirectURI: webRedir, Verifier: verifier})
		}()
		go func() { defer wg.Done(); outErr = h.tokens.Logout(ctx, session) }()
		wg.Wait()
		require.NoError(t, outErr)
		if exErr != nil {
			requireOAuthError(t, exErr, "invalid_grant")
			continue
		}
		_, err := h.tokens.Refresh(ctx, "web", res.RefreshToken)
		requireOAuthError(t, err, "invalid_grant")
	}
}

// Tabs restored together can send a parent after another tab already rotated
// its successor. The replay must get the live head of the chain, or its
// cookie would roll back to a spent token and trip reuse detection later.
func TestRefresh_GraceReplayReturnsLiveHead(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	first := h.exchange(webParams(), h.user(domain.RoleMember))
	second, err := h.tokens.Refresh(ctx, "web", first.RefreshToken)
	require.NoError(t, err)
	h.clock.Advance(time.Second)
	third, err := h.tokens.Refresh(ctx, "web", second.RefreshToken)
	require.NoError(t, err)

	h.clock.Advance(time.Second)
	replay, err := h.tokens.Refresh(ctx, "web", first.RefreshToken)
	require.NoError(t, err)
	require.Equal(t, third.RefreshToken, replay.RefreshToken)

	h.clock.Advance(10 * time.Minute)
	_, err = h.tokens.Refresh(ctx, "web", replay.RefreshToken)
	require.NoError(t, err, "the replayed cookie is still the live token")
}

// After REFRESH_TOKEN_KEY changes, a replay inside the grace window cannot
// recompute its successor. That is invalid_grant, not a server error, and it
// must not revoke the family.
func TestRefresh_GraceReplayAfterKeyChange(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	first := h.exchange(webParams(), h.user(domain.RoleMember))
	second, err := h.tokens.Refresh(ctx, "web", first.RefreshToken)
	require.NoError(t, err)

	rotated := h.tokenService([]byte("fedcba9876543210fedcba9876543210"))
	_, err = rotated.Refresh(ctx, "web", first.RefreshToken)
	requireOAuthError(t, err, "invalid_grant")
	_, err = rotated.Refresh(ctx, "web", second.RefreshToken)
	require.NoError(t, err, "the family survives")
}
