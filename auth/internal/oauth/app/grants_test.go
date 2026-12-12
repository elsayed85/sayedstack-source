package app_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	oauthapp "github.com/elsayed85/sayedstack-auth/internal/oauth/app"
	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
	"github.com/elsayed85/sayedstack-auth/internal/platform/database"
)

func (h *harness) grants() *oauthapp.Grants {
	return oauthapp.NewGrants(oauthapp.GrantsDeps{Store: h.store, Tx: database.NewTransactor(h.pool), Clock: h.clock})
}

// RevokeAllForUser ends everything a user holds, on its own, without relying
// on foreign-key cascades from the users table.
func TestGrants_RevokeAllForUserEndsEverything(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	id, other := h.user(domain.RoleAdmin), h.user(domain.RoleMember)
	web := h.exchange(webParams(), id)
	dash := h.exchange(dashParams(), id)
	pendingCode, session := h.signIn(webParams(), id)
	otherTokens := h.exchange(webParams(), other)

	require.NoError(t, h.grants().RevokeAllForUser(ctx, id))

	for client, tok := range map[string]string{"web": web.RefreshToken, "dashboard": dash.RefreshToken} {
		_, err := h.tokens.Refresh(ctx, client, tok)
		requireOAuthError(t, err, "invalid_grant")
	}
	_, err := h.tokens.ExchangeCode(ctx, oauthapp.ExchangeInput{ClientID: "web", Code: pendingCode, RedirectURI: webRedir, Verifier: verifier})
	requireOAuthError(t, err, "invalid_grant")
	again, err := h.authz.Authorize(ctx, webParams(), session)
	require.NoError(t, err)
	require.NotEqual(t, uuid.Nil, again.SignInRequestID, "the session is gone")

	_, err = h.tokens.Refresh(ctx, "web", otherTokens.RefreshToken)
	require.NoError(t, err, "other users are untouched")
}

func TestGrants_ActiveSignInsListsLiveFamiliesOnly(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	id := h.user(domain.RoleAdmin)
	web := h.exchange(webParams(), id)
	h.clock.Advance(time.Minute)
	h.exchange(dashParams(), id)
	require.NoError(t, h.tokens.Revoke(ctx, "web", web.RefreshToken))

	got, err := h.grants().ActiveSignIns(ctx, id)
	require.NoError(t, err)
	require.Equal(t, []oauthapp.ActiveSignIn{{ClientID: "dashboard", Since: t0.Add(time.Minute)}}, got)
}

// Purge removes expired requests, codes and sessions, and families dead for
// longer than the retention period, and nothing that is still live.
func TestGrants_PurgeKeepsLiveRows(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	id := h.user(domain.RoleMember)
	live := h.exchange(webParams(), id)
	revoked := h.exchange(webParams(), id)
	require.NoError(t, h.tokens.Revoke(ctx, "web", revoked.RefreshToken))
	_, err := h.authz.Authorize(ctx, webParams(), "") // a pending request
	require.NoError(t, err)

	count := func(table string) int {
		var n int
		require.NoError(t, h.pool.QueryRow(ctx, "SELECT count(*) FROM "+table).Scan(&n))
		return n
	}
	n, err := h.grants().Purge(ctx)
	require.NoError(t, err)
	require.Zero(t, n, "nothing has expired yet")

	h.clock.Advance(domain.AuthRequestTTL + time.Second)
	_, err = h.grants().Purge(ctx)
	require.NoError(t, err)
	require.Zero(t, count("authorization_requests"))
	require.Zero(t, count("authorization_codes"), "60 s codes are gone")
	require.Equal(t, 2, count("refresh_token_families"), "the revoked family is kept for the retention period")

	h.clock.Advance(domain.DeadFamilyRetention)
	_, err = h.grants().Purge(ctx)
	require.NoError(t, err)
	require.Equal(t, 1, count("refresh_token_families"))
	require.Equal(t, 2, count("auth_sessions"), "sessions live 30 days")
	_, err = h.tokens.Refresh(ctx, "web", live.RefreshToken)
	require.NoError(t, err, "the live family survives")
}
