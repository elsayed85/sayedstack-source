// Package app holds the identity use cases.
package app

import (
	"context"
	"errors"
	"fmt"
	"sort"

	"github.com/google/uuid"

	"github.com/elsayed85/sayedstack-auth/internal/identity/domain"
	"github.com/elsayed85/sayedstack-auth/internal/platform/clock"
)

// ErrUnknownProvider means no provider is configured under that ID.
var ErrUnknownProvider = errors.New("unknown identity provider")

// Service signs users in through identity providers and manages their records.
type Service struct {
	users     UserRepository
	providers map[string]Provider
	policy    domain.RolePolicy
	clock     clock.Clock
}

// NewService wires the identity use cases. providers is keyed by provider ID
// ("github"), which is also the path segment in /login/{id} and /callback/{id}.
func NewService(users UserRepository, providers map[string]Provider, policy domain.RolePolicy, clk clock.Clock) *Service {
	return &Service{users: users, providers: providers, policy: policy, clock: clk}
}

// Providers lists the configured providers, sorted by ID.
func (s *Service) Providers() []ProviderInfo {
	out := make([]ProviderInfo, 0, len(s.providers))
	for id, p := range s.providers {
		out = append(out, ProviderInfo{ID: id, DisplayName: p.DisplayName})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}

func (s *Service) provider(id string) (Provider, error) {
	p, ok := s.providers[id]
	if !ok {
		return Provider{}, fmt.Errorf("%w: %q", ErrUnknownProvider, id)
	}
	return p, nil
}

// AuthCodeURL returns the provider's authorization URL.
func (s *Service) AuthCodeURL(provider, state, verifier string) (string, error) {
	p, err := s.provider(provider)
	if err != nil {
		return "", err
	}
	return p.Client.AuthCodeURL(state, verifier), nil
}

// SignIn exchanges the provider's code and returns the (possibly new) user.
func (s *Service) SignIn(ctx context.Context, provider, code, verifier string) (domain.User, error) {
	p, err := s.provider(provider)
	if err != nil {
		return domain.User{}, err
	}
	ident, err := p.Client.Exchange(ctx, code, verifier)
	if err != nil {
		return domain.User{}, fmt.Errorf("identity provider %s: %w", provider, err)
	}
	if ident.Subject == "" {
		return domain.User{}, fmt.Errorf("identity provider %s: no subject", provider)
	}
	// The provider that ran the exchange owns the identity, whatever the
	// adapter reports.
	ident.Provider = provider
	id, err := uuid.NewV7()
	if err != nil {
		return domain.User{}, err
	}
	return s.users.UpsertByIdentity(ctx, ident, id, s.clock.Now())
}

// Get returns a user or domain.ErrUserNotFound.
func (s *Service) Get(ctx context.Context, id uuid.UUID) (domain.User, error) {
	return s.users.Get(ctx, id)
}

// IsAdmin reports whether u holds the admin role.
func (s *Service) IsAdmin(u domain.User) bool { return s.policy.IsAdmin(u) }

// Delete removes a user; identities, sessions and tokens go with it (foreign keys cascade).
func (s *Service) Delete(ctx context.Context, id uuid.UUID) error {
	return s.users.Delete(ctx, id)
}
