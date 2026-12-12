package app_test

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/identity/adapters/postgres"
	identityapp "github.com/elsayed85/sayedstack-auth/internal/identity/app"
	"github.com/elsayed85/sayedstack-auth/internal/identity/domain"
	"github.com/elsayed85/sayedstack-auth/internal/platform/clock"
	"github.com/elsayed85/sayedstack-auth/internal/platform/database"
	"github.com/elsayed85/sayedstack-auth/internal/platform/database/pgtest"
)

// fakeProvider returns whatever identity the test sets for a code.
type fakeProvider struct {
	mu       sync.Mutex
	profiles map[string]domain.Identity
	verifier string
}

func (f *fakeProvider) AuthCodeURL(state, verifier string) string {
	return "https://github.test/login?state=" + state
}

func (f *fakeProvider) Exchange(_ context.Context, code, verifier string) (domain.Identity, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.verifier = verifier
	p, ok := f.profiles[code]
	if !ok {
		return domain.Identity{}, errors.New("bad code")
	}
	return p, nil
}

var t0 = time.Date(2026, 12, 5, 12, 0, 0, 0, time.UTC)

func newService(t *testing.T) (*identityapp.Service, *fakeProvider, *clock.Fake) {
	pool := pgtest.New(t)
	provider := &fakeProvider{profiles: map[string]domain.Identity{
		"ada":     {Subject: "1", Login: "ada", Name: "Ada Lovelace", AvatarURL: "https://avatars.githubusercontent.com/u/1"},
		"ada-new": {Subject: "1", Login: "ada-renamed", Name: "Ada L.", AvatarURL: "https://avatars.githubusercontent.com/u/1?v=2"},
		"admin":   {Subject: "42", Login: "sayed"},
		// A provider must not be able to claim another provider's identity.
		"spoof": {Provider: "google", Subject: "1", Login: "mallory"},
	}}
	other := &fakeProvider{profiles: map[string]domain.Identity{
		"ada": {Subject: "1", Login: "ada@other"},
	}}
	clk := clock.NewFake(t0)
	svc := identityapp.NewService(
		postgres.NewUserRepository(pool, database.NewTransactor(pool)),
		map[string]identityapp.Provider{
			"github": {DisplayName: "GitHub", Client: provider},
			"other":  {DisplayName: "Other", Client: other},
		},
		domain.NewRolePolicy([]domain.IdentityKey{{Provider: "github", Subject: "42"}}), clk)
	return svc, provider, clk
}

func TestSignIn_CreatesUserWithUUIDv7(t *testing.T) {
	svc, provider, _ := newService(t)
	u, err := svc.SignIn(context.Background(), "github", "ada", "verifier-1")
	require.NoError(t, err)
	require.Equal(t, uuid.Version(7), u.ID.Version())
	require.Equal(t, "verifier-1", provider.verifier)
	require.Equal(t, []domain.Identity{{Provider: "github", Subject: "1", Login: "ada", Name: "Ada Lovelace", AvatarURL: "https://avatars.githubusercontent.com/u/1"}}, u.Identities)
	require.Equal(t, t0, u.CreatedAt)
}

func TestSignIn_SameSubjectKeepsUserIDAndUpdatesProfile(t *testing.T) {
	svc, _, clk := newService(t)
	ctx := context.Background()
	first, err := svc.SignIn(ctx, "github", "ada", "v")
	require.NoError(t, err)
	clk.Advance(time.Hour)
	second, err := svc.SignIn(ctx, "github", "ada-new", "v")
	require.NoError(t, err)
	require.Equal(t, first.ID, second.ID)
	require.Len(t, second.Identities, 1)
	require.Equal(t, "ada-renamed", second.Primary().Login)
	require.Equal(t, "Ada L.", second.Primary().Name)
	require.Equal(t, t0, second.CreatedAt)
	require.Equal(t, t0.Add(time.Hour), second.UpdatedAt)
}

func TestSignIn_ConcurrentFirstSignInsMakeOneUser(t *testing.T) {
	svc, _, _ := newService(t)
	ids := make(chan uuid.UUID, 8)
	var wg sync.WaitGroup
	for range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			u, err := svc.SignIn(context.Background(), "github", "ada", "v")
			require.NoError(t, err)
			ids <- u.ID
		}()
	}
	wg.Wait()
	close(ids)
	seen := map[uuid.UUID]bool{}
	for id := range ids {
		seen[id] = true
	}
	require.Len(t, seen, 1)
}

func TestSignIn_ProviderErrorIsReturned(t *testing.T) {
	svc, _, _ := newService(t)
	_, err := svc.SignIn(context.Background(), "github", "unknown", "v")
	require.Error(t, err)
}

func TestSignIn_UnknownProvider(t *testing.T) {
	svc, _, _ := newService(t)
	_, err := svc.SignIn(context.Background(), "nope", "ada", "v")
	require.ErrorIs(t, err, identityapp.ErrUnknownProvider)
	_, err = svc.AuthCodeURL("nope", "s", "v")
	require.ErrorIs(t, err, identityapp.ErrUnknownProvider)
	u, err := svc.AuthCodeURL("github", "s", "v")
	require.NoError(t, err)
	require.Contains(t, u, "state=s")
}

// Subjects are only unique within one provider: subject "1" at another
// provider is a different person and gets a different user.
func TestSignIn_SameSubjectAtAnotherProviderIsAnotherUser(t *testing.T) {
	svc, _, _ := newService(t)
	ctx := context.Background()
	a, err := svc.SignIn(ctx, "github", "ada", "v")
	require.NoError(t, err)
	b, err := svc.SignIn(ctx, "other", "ada", "v")
	require.NoError(t, err)
	require.NotEqual(t, a.ID, b.ID)
	require.Equal(t, "other", b.Primary().Provider)
}

func TestSignIn_ProviderCannotClaimAnotherProvidersIdentity(t *testing.T) {
	svc, _, _ := newService(t)
	u, err := svc.SignIn(context.Background(), "github", "spoof", "v")
	require.NoError(t, err)
	require.Equal(t, "github", u.Primary().Provider)
}

func TestProviders_SortedWithDisplayNames(t *testing.T) {
	svc, _, _ := newService(t)
	require.Equal(t, []identityapp.ProviderInfo{{ID: "github", DisplayName: "GitHub"}, {ID: "other", DisplayName: "Other"}}, svc.Providers())
}

func TestGet_NotFound(t *testing.T) {
	svc, _, _ := newService(t)
	_, err := svc.Get(context.Background(), uuid.Must(uuid.NewV7()))
	require.ErrorIs(t, err, domain.ErrUserNotFound)
}

func TestIsAdmin(t *testing.T) {
	svc, _, _ := newService(t)
	ctx := context.Background()
	admin, _ := svc.SignIn(ctx, "github", "admin", "v")
	member, _ := svc.SignIn(ctx, "github", "ada", "v")
	require.True(t, svc.IsAdmin(admin))
	require.False(t, svc.IsAdmin(member))
}

func TestDelete(t *testing.T) {
	svc, _, _ := newService(t)
	ctx := context.Background()
	u, _ := svc.SignIn(ctx, "github", "ada", "v")
	require.NoError(t, svc.Delete(ctx, u.ID))
	_, err := svc.Get(ctx, u.ID)
	require.ErrorIs(t, err, domain.ErrUserNotFound)
	require.ErrorIs(t, svc.Delete(ctx, u.ID), domain.ErrUserNotFound)
}
