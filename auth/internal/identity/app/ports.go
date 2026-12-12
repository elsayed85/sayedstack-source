package app

import (
	"context"
	"time"

	"github.com/google/uuid"

	"github.com/elsayed85/sayedstack-auth/internal/identity/domain"
)

// UserRepository stores users. Implementations join a transaction carried in ctx.
type UserRepository interface {
	// UpsertByIdentity returns the user linked to the identity's provider and
	// subject, creating it with newID if none exists, and refreshes the
	// identity's profile fields.
	UpsertByIdentity(ctx context.Context, i domain.Identity, newID uuid.UUID, now time.Time) (domain.User, error)
	Get(ctx context.Context, id uuid.UUID) (domain.User, error)
	Delete(ctx context.Context, id uuid.UUID) error
}

// ProviderClient talks to one external identity provider.
type ProviderClient interface {
	AuthCodeURL(state, verifier string) string
	// Exchange trades the provider's code for the signed-in account. It fills
	// Subject and the profile fields; the service sets Provider.
	Exchange(ctx context.Context, code, verifier string) (domain.Identity, error)
}

// Provider is a configured identity provider.
type Provider struct {
	DisplayName string // shown on the sign-in page, e.g. "GitHub"
	Client      ProviderClient
}

// ProviderInfo describes a provider for the sign-in page.
type ProviderInfo struct {
	ID          string
	DisplayName string
}
