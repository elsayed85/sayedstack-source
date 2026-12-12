// Package app holds the account use cases: profile, export, deletion and the
// worker that tells other services about deletions.
package app

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"

	"github.com/elsayed85/sayedstack-auth/internal/account/domain"
)

// Errors.
var (
	ErrUserGone         = errors.New("user no longer exists")
	ErrExportIncomplete = errors.New("a service could not export its data")
	ErrNoJob            = errors.New("no due job")
)

// UserView is the account's own data. Login, Name and Picture come from the
// identity used most recently, as in access tokens.
type UserView struct {
	ID         uuid.UUID
	Role       string
	Login      string
	Name       string
	Picture    string
	Identities []IdentityView
	CreatedAt  time.Time
	UpdatedAt  time.Time
}

// IdentityView is a linked account at an identity provider.
type IdentityView struct {
	Provider string
	Subject  string
	Login    string
	Name     string
	Picture  string
}

// Users reads and deletes users (the identity module). Delete must join the
// transaction in ctx and cascade to sessions and tokens.
type Users interface {
	Get(ctx context.Context, id uuid.UUID) (UserView, error)
	Delete(ctx context.Context, id uuid.UUID) error
}

// SignIn is a live sign-in (refresh-token family) for the export.
type SignIn struct {
	ClientID string
	Since    time.Time
}

// Grants lists and ends a user's sign-ins (the oauth module). RevokeAll must
// join the transaction in ctx.
type Grants interface {
	ActiveSignIns(ctx context.Context, userID uuid.UUID) ([]SignIn, error)
	RevokeAll(ctx context.Context, userID uuid.UUID) error
}

// JobStore persists deletion jobs.
type JobStore interface {
	Enqueue(ctx context.Context, jobs []domain.DeletionJob) error
	// ClaimNext locks the oldest due job (call inside a transaction) or returns ErrNoJob.
	ClaimNext(ctx context.Context, now time.Time) (domain.DeletionJob, error)
	MarkDone(ctx context.Context, id uuid.UUID, at time.Time) error
	MarkFailed(ctx context.Context, id uuid.UUID, attempts int, next time.Time, lastErr string) error
}

// HookClient calls other services' internal endpoints with a service token.
type HookClient interface {
	DeleteUser(ctx context.Context, url string, sub uuid.UUID) error
	ExportUser(ctx context.Context, url string, sub uuid.UUID) (json.RawMessage, error)
}

// Transactor runs fn atomically.
type Transactor interface {
	WithinTx(ctx context.Context, fn func(ctx context.Context) error) error
}
