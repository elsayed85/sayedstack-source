// Package app holds the authorization server's use cases: authorize, sign-in
// through an identity provider, token issue and rotation, revocation, logout.
package app

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"

	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
)

// Errors returned by use cases.
var (
	ErrNotFound           = errors.New("not found") // returned by stores
	ErrUnknownUser        = errors.New("unknown user")
	ErrUnknownProvider    = errors.New("unknown identity provider")
	ErrRequestNotFound    = errors.New("sign-in request not found or expired")
	ErrLoginStateMismatch = errors.New("sign-in state does not match this browser")
	ErrProviderFailed     = errors.New("identity provider sign-in failed")
)

// IdentityProvider signs a user in with an external provider. One per
// provider name ("github"); adding Google means adding an entry, not changing
// this module.
type IdentityProvider interface {
	// DisplayName names the provider on the sign-in page, e.g. "GitHub".
	DisplayName() string
	AuthCodeURL(state, verifier string) (string, error)
	// SignIn exchanges the provider's code and returns the internal user ID,
	// creating the user on first sign-in.
	SignIn(ctx context.Context, code, verifier string) (uuid.UUID, error)
}

// UserProfile is what token issue needs to know about a user.
type UserProfile struct {
	ID      uuid.UUID
	Role    domain.Role
	Name    string
	Login   string
	Picture string
}

// UserDirectory looks users up; it returns ErrUnknownUser for deleted users.
type UserDirectory interface {
	Lookup(ctx context.Context, id uuid.UUID) (UserProfile, error)
}

// AccessToken is an access token to be signed.
type AccessToken struct {
	ID        uuid.UUID
	Subject   uuid.UUID
	ClientID  string
	Audience  []string
	Scope     domain.ScopeSet
	Role      domain.Role
	Name      string
	Login     string
	Picture   string
	IssuedAt  time.Time
	ExpiresAt time.Time
}

// AccessTokenSigner turns an AccessToken into a signed JWT.
type AccessTokenSigner interface {
	Sign(AccessToken) (string, error)
}

// Transactor runs fn atomically; stores join the transaction through ctx.
type Transactor interface {
	WithinTx(ctx context.Context, fn func(ctx context.Context) error) error
}

// RequestStore persists pending authorization requests.
type RequestStore interface {
	CreateRequest(ctx context.Context, p domain.PendingAuthorization) error
	GetRequest(ctx context.Context, id uuid.UUID) (domain.PendingAuthorization, error)
	AttachLogin(ctx context.Context, id uuid.UUID, provider string, stateHash []byte, verifier string) error
	// ConsumeRequestByLoginState deletes and returns the request (single use).
	ConsumeRequestByLoginState(ctx context.Context, stateHash []byte) (domain.PendingAuthorization, error)
}

// SessionStore persists Auth sessions by token hash.
type SessionStore interface {
	CreateSession(ctx context.Context, s domain.Session, tokenHash []byte) error
	FindSession(ctx context.Context, tokenHash []byte) (domain.Session, error)
	// LockSessionForLogout reads the session with an exclusive row lock.
	LockSessionForLogout(ctx context.Context, tokenHash []byte) (domain.Session, error)
	// ShareLockSession holds the session row against deletion until the
	// transaction ends; ErrNotFound once it is gone.
	ShareLockSession(ctx context.Context, id uuid.UUID) error
	DeleteSession(ctx context.Context, tokenHash []byte) (domain.Session, error)
}

// CodeStore persists authorization codes by hash.
type CodeStore interface {
	CreateCode(ctx context.Context, c domain.Code, codeHash []byte) error
	// PeekCodeSession reads the session a code belongs to, without a lock,
	// so the session can be locked before the code (see queries.sql).
	PeekCodeSession(ctx context.Context, codeHash []byte) (uuid.NullUUID, error)
	// LockCode reads the code with a row lock (call inside a transaction).
	LockCode(ctx context.Context, codeHash []byte) (domain.Code, error)
	MarkCodeUsed(ctx context.Context, id uuid.UUID, usedAt time.Time, familyID uuid.UUID) error
}

// TokenStore persists refresh-token families and tokens.
type TokenStore interface {
	CreateFamily(ctx context.Context, f domain.Family) error
	LockFamily(ctx context.Context, id uuid.UUID) (domain.Family, error)
	RevokeFamily(ctx context.Context, id uuid.UUID, at time.Time, reason domain.RevocationReason) error
	RevokeFamiliesBySession(ctx context.Context, sessionID uuid.UUID, at time.Time, reason domain.RevocationReason) error
	CreateRefreshToken(ctx context.Context, t domain.RefreshToken, tokenHash []byte) error
	LockRefreshToken(ctx context.Context, tokenHash []byte) (domain.RefreshToken, error)
	MarkRotated(ctx context.Context, id uuid.UUID, at time.Time, successorID uuid.UUID) error
}

// GrantStore is what the Grants use cases need.
type GrantStore interface {
	ListActiveFamilies(ctx context.Context, userID uuid.UUID, now time.Time) ([]ActiveSignIn, error)
	// DeleteSessionsForUser takes each session's row lock, so it waits for
	// code redemptions in flight (see queries.sql for the lock order).
	DeleteSessionsForUser(ctx context.Context, userID uuid.UUID) error
	RevokeFamiliesForUser(ctx context.Context, userID uuid.UUID, at time.Time, reason domain.RevocationReason) error
	DeleteCodesForUser(ctx context.Context, userID uuid.UUID) error
	// Purge deletes expired requests, codes and sessions, and families dead
	// since before deadBefore, and returns the number of rows deleted.
	Purge(ctx context.Context, now, deadBefore time.Time) (int64, error)
}
