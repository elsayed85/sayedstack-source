package domain

import (
	"time"

	"github.com/google/uuid"
)

// PendingAuthorization is a validated /authorize request stored while the
// user signs in with the identity provider.
type PendingAuthorization struct {
	ID               uuid.UUID
	ClientID         string
	RedirectURI      string
	CodeChallenge    string
	State            string
	Scope            ScopeSet
	Resource         string
	Provider         string // set when the user starts a provider login
	ProviderVerifier string // our PKCE verifier for the provider leg
	CreatedAt        time.Time
	ExpiresAt        time.Time
}

// ExpiredAt reports whether the request is no longer usable at t.
func (p PendingAuthorization) ExpiredAt(t time.Time) bool { return !t.Before(p.ExpiresAt) }

// Session is the Auth session cookie's server side: it lets a second app
// sign in without another identity-provider round trip.
type Session struct {
	ID        uuid.UUID
	UserID    uuid.UUID
	CreatedAt time.Time
	ExpiresAt time.Time
}

// ActiveAt reports whether the session is valid at t.
func (s Session) ActiveAt(t time.Time) bool { return t.Before(s.ExpiresAt) }

// Code is an issued authorization code (stored hashed).
type Code struct {
	ID            uuid.UUID
	ClientID      string
	RedirectURI   string
	CodeChallenge string
	Scope         ScopeSet
	Audience      []string
	UserID        uuid.UUID
	SessionID     uuid.NullUUID
	FamilyID      uuid.NullUUID // the family this code produced, once used
	CreatedAt     time.Time
	ExpiresAt     time.Time
	UsedAt        *time.Time
}

// ExpiredAt reports whether the code can no longer be exchanged at t.
func (c Code) ExpiredAt(t time.Time) bool { return !t.Before(c.ExpiresAt) }
