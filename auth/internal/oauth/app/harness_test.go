package app_test

import (
	"context"
	"errors"
	"net/url"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/keys"
	"github.com/elsayed85/sayedstack-auth/internal/oauth/adapters/clientsfile"
	"github.com/elsayed85/sayedstack-auth/internal/oauth/adapters/jwtsigner"
	"github.com/elsayed85/sayedstack-auth/internal/oauth/adapters/postgres"
	oauthapp "github.com/elsayed85/sayedstack-auth/internal/oauth/app"
	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
	"github.com/elsayed85/sayedstack-auth/internal/platform/clock"
	"github.com/elsayed85/sayedstack-auth/internal/platform/database"
	"github.com/elsayed85/sayedstack-auth/internal/platform/database/pgtest"
)

const (
	issuer    = "https://auth.sayedstack.com"
	apiAud    = "https://api.sayedstack.com"
	webRedir  = "https://sayedstack.com/auth/callback"
	dashRedir = "https://dashboard.sayedstack.com/auth/callback"
	// RFC 7636 Appendix B.
	verifier  = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
	challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
)

var t0 = time.Date(2026, 12, 5, 12, 0, 0, 0, time.UTC)

// fakeProvider stands in for GitHub: code "good-<user id>" signs that user in.
type fakeProvider struct {
	mu           sync.Mutex
	lastVerifier string
}

func (f *fakeProvider) DisplayName() string { return "GitHub" }

func (f *fakeProvider) AuthCodeURL(state, verifier string) (string, error) {
	return "https://github.test/authorize?state=" + url.QueryEscape(state), nil
}

func (f *fakeProvider) SignIn(_ context.Context, code, verifier string) (uuid.UUID, error) {
	f.mu.Lock()
	f.lastVerifier = verifier
	f.mu.Unlock()
	if len(code) > 5 && code[:5] == "good-" {
		return uuid.Parse(code[5:])
	}
	return uuid.Nil, errors.New("github rejected the code")
}

// directory is an in-memory UserDirectory over users the harness inserted.
type directory struct {
	mu    sync.Mutex
	users map[uuid.UUID]oauthapp.UserProfile
}

func (d *directory) Lookup(_ context.Context, id uuid.UUID) (oauthapp.UserProfile, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	u, ok := d.users[id]
	if !ok {
		return oauthapp.UserProfile{}, oauthapp.ErrUnknownUser
	}
	return u, nil
}

type harness struct {
	t         *testing.T
	pool      *pgxpool.Pool
	clock     *clock.Fake
	provider  *fakeProvider
	dir       *directory
	store     *postgres.Store
	clients   *clientsfile.Registry
	authz     *oauthapp.Authorizer
	tokens    *oauthapp.TokenService
	keys      *keys.Set
	resources domain.Resources
}

func newHarness(t *testing.T) *harness {
	t.Helper()
	pool := pgtest.New(t)
	clients, err := clientsfile.Load("../../../config/clients.production.json")
	require.NoError(t, err)
	h := &harness{
		t: t, pool: pool, clock: clock.NewFake(t0), provider: &fakeProvider{},
		dir:       &directory{users: map[uuid.UUID]oauthapp.UserProfile{}},
		store:     postgres.NewStore(pool),
		clients:   clients,
		resources: domain.Resources{API: apiAud, Auth: issuer},
	}
	h.authz = oauthapp.NewAuthorizer(oauthapp.AuthorizerDeps{
		Issuer: issuer, Resources: h.resources, Clients: clients,
		Providers: map[string]oauthapp.IdentityProvider{"github": h.provider},
		Users:     h.dir, Store: h.store, Tx: database.NewTransactor(pool), Clock: h.clock,
	})
	pemBytes, err := keys.Generate()
	require.NoError(t, err)
	key, err := keys.Parse(pemBytes)
	require.NoError(t, err)
	h.keys = keys.NewSet(key, nil)
	h.tokens = h.tokenService([]byte("0123456789abcdef0123456789abcdef"))
	return h
}

// tokenService builds a TokenService over the harness store with refreshKey.
func (h *harness) tokenService(refreshKey []byte) *oauthapp.TokenService {
	return oauthapp.NewTokenService(oauthapp.TokenServiceDeps{
		Issuer: issuer, Clients: h.clients, Users: h.dir, Store: h.store, Tx: database.NewTransactor(h.pool),
		Clock: h.clock, Signer: jwtsigner.New(keys.NewIssuer(h.keys), issuer), RefreshKey: refreshKey,
	})
}

// claims verifies an access token against the harness keys.
func (h *harness) claims(raw string) keys.Claims {
	h.t.Helper()
	c, err := keys.NewVerifier(h.keys, issuer, h.clock).Verify(raw, apiAud)
	require.NoError(h.t, err)
	return c
}

// exchange runs the authorization_code grant for a fresh sign-in.
func (h *harness) exchange(p domain.AuthorizeParams, userID uuid.UUID) oauthapp.TokenResult {
	h.t.Helper()
	code, _ := h.signIn(p, userID)
	res, err := h.tokens.ExchangeCode(context.Background(), oauthapp.ExchangeInput{
		ClientID: p.ClientID, Code: code, RedirectURI: p.RedirectURI, Verifier: verifier,
	})
	require.NoError(h.t, err)
	return res
}

func (h *harness) setRole(id uuid.UUID, role domain.Role) {
	h.dir.mu.Lock()
	defer h.dir.mu.Unlock()
	u := h.dir.users[id]
	u.Role = role
	h.dir.users[id] = u
}

// user inserts a user row (codes and families reference it) and registers its profile.
func (h *harness) user(role domain.Role) uuid.UUID {
	h.t.Helper()
	id := uuid.Must(uuid.NewV7())
	_, err := h.pool.Exec(context.Background(), "INSERT INTO users (id, created_at, updated_at) VALUES ($1, $2, $2)", id, t0)
	require.NoError(h.t, err)
	h.dir.mu.Lock()
	h.dir.users[id] = oauthapp.UserProfile{ID: id, Role: role, Name: "Ada", Login: "ada", Picture: "https://avatars.githubusercontent.com/u/1"}
	h.dir.mu.Unlock()
	return id
}

func webParams() domain.AuthorizeParams {
	return domain.AuthorizeParams{
		ClientID: "web", RedirectURI: webRedir, ResponseType: "code",
		CodeChallenge: challenge, CodeChallengeMethod: "S256", State: "st-1",
	}
}

// signIn runs /authorize → login → callback and returns the code and session token.
func (h *harness) signIn(p domain.AuthorizeParams, userID uuid.UUID) (code, sessionToken string) {
	h.t.Helper()
	ctx := context.Background()
	out, err := h.authz.Authorize(ctx, p, "")
	require.NoError(h.t, err)
	require.NotEqual(h.t, uuid.Nil, out.SignInRequestID)
	_, state, err := h.authz.StartLogin(ctx, out.SignInRequestID, "github")
	require.NoError(h.t, err)
	done, err := h.authz.CompleteLogin(ctx, oauthapp.CallbackInput{
		Provider: "github", State: state, CookieState: state, Code: "good-" + userID.String(),
	})
	require.NoError(h.t, err)
	return queryOf(h.t, done.RedirectURL).Get("code"), done.SessionToken
}

func queryOf(t *testing.T, raw string) url.Values {
	t.Helper()
	u, err := url.Parse(raw)
	require.NoError(t, err)
	return u.Query()
}
