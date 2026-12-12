package httpapi_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/account/adapters/httpapi"
	accountapp "github.com/elsayed85/sayedstack-auth/internal/account/app"
	"github.com/elsayed85/sayedstack-auth/internal/keys"
	"github.com/elsayed85/sayedstack-auth/internal/platform/clock"
)

const (
	issuer = "https://auth.sayedstack.com"
	apiAud = "https://api.sayedstack.com"
)

var (
	t0  = time.Date(2026, 12, 5, 12, 0, 0, 0, time.UTC)
	sub = uuid.MustParse("0193a0f4-0000-7000-8000-000000000001")
)

type fakeAccount struct {
	deleted []uuid.UUID
	err     error
}

func (f *fakeAccount) Me(_ context.Context, id uuid.UUID) (accountapp.UserView, error) {
	if f.err != nil {
		return accountapp.UserView{}, f.err
	}
	return accountapp.UserView{
		ID: id, Role: "member", Login: "octo", Name: "Octo", Picture: "https://a/7", CreatedAt: t0, UpdatedAt: t0,
		Identities: []accountapp.IdentityView{{Provider: "github", Subject: "7", Login: "octo", Name: "Octo", Picture: "https://a/7"}},
	}, nil
}

func (f *fakeAccount) Export(ctx context.Context, id uuid.UUID) (accountapp.ExportDocument, error) {
	if f.err != nil {
		return accountapp.ExportDocument{}, f.err
	}
	me, _ := f.Me(ctx, id)
	return accountapp.ExportDocument{ExportedAt: t0, Account: me,
		SignIns:  []accountapp.SignIn{{ClientID: "web", Since: t0}},
		Services: map[string]json.RawMessage{"content": json.RawMessage(`{"questions":[]}`)}}, nil
}

func (f *fakeAccount) Delete(_ context.Context, id uuid.UUID) error {
	if f.err != nil {
		return f.err
	}
	f.deleted = append(f.deleted, id)
	return nil
}

type env struct {
	mux     http.Handler
	issuer  *keys.Issuer
	account *fakeAccount
	cleared bool
}

func newEnv(t *testing.T) *env {
	t.Helper()
	pemBytes, err := keys.Generate()
	require.NoError(t, err)
	k, err := keys.Parse(pemBytes)
	require.NoError(t, err)
	set := keys.NewSet(k, nil)
	e := &env{issuer: keys.NewIssuer(set), account: &fakeAccount{}}
	mux := http.NewServeMux()
	httpapi.NewHandlers(e.account, keys.NewVerifier(set, issuer, clock.NewFake(t0)), issuer,
		func(w http.ResponseWriter) { e.cleared = true }).Register(mux)
	e.mux = mux
	return e
}

func (e *env) token(t *testing.T, mutate func(*keys.Claims)) string {
	t.Helper()
	c := keys.Claims{Issuer: issuer, Subject: sub.String(), Audience: []string{apiAud, issuer}, ClientID: "web",
		Scope: "account votes:write", IssuedAt: t0, Expiry: t0.Add(10 * time.Minute), ID: "j"}
	if mutate != nil {
		mutate(&c)
	}
	raw, err := e.issuer.Sign(c)
	require.NoError(t, err)
	return raw
}

func (e *env) do(method, path, token string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, nil)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	e.mux.ServeHTTP(rec, req)
	return rec
}

func TestMe_ReturnsProfile(t *testing.T) {
	e := newEnv(t)
	rec := e.do(http.MethodGet, "/v1/me", e.token(t, nil))
	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, "no-store", rec.Header().Get("Cache-Control"))
	require.JSONEq(t, `{
		"id": "`+sub.String()+`", "role": "member",
		"login": "octo", "name": "Octo", "picture": "https://a/7",
		"identities": [{"provider": "github", "subject": "7", "login": "octo", "name": "Octo", "picture": "https://a/7"}],
		"created_at": "2026-12-05T12:00:00Z"
	}`, rec.Body.String())
}

func TestRequireBearer_Rejections(t *testing.T) {
	e := newEnv(t)
	cases := map[string]struct {
		token  string
		status int
		errStr string
	}{
		"missing":               {"", 401, `Bearer error="invalid_token"`},
		"api-only audience":     {e.token(t, func(c *keys.Claims) { c.Audience = []string{apiAud} }), 401, `error="invalid_token"`},
		"expired":               {e.token(t, func(c *keys.Claims) { c.Expiry = t0.Add(-time.Minute) }), 401, `error="invalid_token"`},
		"garbage":               {"abc", 401, `error="invalid_token"`},
		"subject not a uuid":    {e.token(t, func(c *keys.Claims) { c.Subject = "service:auth" }), 401, `error="invalid_token"`},
		"missing account scope": {e.token(t, func(c *keys.Claims) { c.Scope = "votes:write" }), 403, `error="insufficient_scope", scope="account"`},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			rec := e.do(http.MethodGet, "/v1/me", tc.token)
			require.Equal(t, tc.status, rec.Code)
			require.Contains(t, rec.Header().Get("WWW-Authenticate"), tc.errStr)
			require.Equal(t, "application/problem+json", rec.Header().Get("Content-Type"))
		})
	}
}

func TestMe_DeletedUserIs401(t *testing.T) {
	e := newEnv(t)
	e.account.err = accountapp.ErrUserGone
	rec := e.do(http.MethodGet, "/v1/me", e.token(t, nil))
	require.Equal(t, http.StatusUnauthorized, rec.Code)
	require.Contains(t, rec.Body.String(), "account-deleted")
}

func TestExport_Attachment(t *testing.T) {
	e := newEnv(t)
	rec := e.do(http.MethodGet, "/v1/me/export", e.token(t, nil))
	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, `attachment; filename="sayedstack-account.json"`, rec.Header().Get("Content-Disposition"))
	var doc map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &doc))
	require.Equal(t, "2026-12-05T12:00:00Z", doc["exported_at"])
	require.Equal(t, "octo", doc["account"].(map[string]any)["login"])
	require.Equal(t, []any{map[string]any{"client_id": "web", "since": "2026-12-05T12:00:00Z"}}, doc["sign_ins"])
	require.Equal(t, map[string]any{"content": map[string]any{"questions": []any{}}}, doc["services"])
}

func TestExport_IncompleteIs503(t *testing.T) {
	e := newEnv(t)
	e.account.err = accountapp.ErrExportIncomplete
	rec := e.do(http.MethodGet, "/v1/me/export", e.token(t, nil))
	require.Equal(t, http.StatusServiceUnavailable, rec.Code)
	require.Contains(t, rec.Body.String(), "export-unavailable")
}

func TestDelete_204AndClearsBrowserState(t *testing.T) {
	e := newEnv(t)
	rec := e.do(http.MethodDelete, "/v1/me", e.token(t, nil))
	require.Equal(t, http.StatusNoContent, rec.Code)
	require.Equal(t, []uuid.UUID{sub}, e.account.deleted)
	require.True(t, e.cleared)
}

func TestDelete_RequiresAccountScope(t *testing.T) {
	e := newEnv(t)
	rec := e.do(http.MethodDelete, "/v1/me", e.token(t, func(c *keys.Claims) { c.Scope = "content:admin" }))
	require.Equal(t, http.StatusForbidden, rec.Code)
	require.Empty(t, e.account.deleted)
}
