// Package domain holds the identity rules: who a user is and how their role
// is decided. Users are keyed by an internal UUIDv7, never by a provider's
// username, so a rename at the provider or a second provider changes nothing
// downstream.
package domain

import (
	"errors"
	"time"

	"github.com/google/uuid"
)

// ErrUserNotFound means no user has the given ID.
var ErrUserNotFound = errors.New("user not found")

// User is a person with an account.
type User struct {
	ID         uuid.UUID
	Identities []Identity // most recently used first
	CreatedAt  time.Time
	UpdatedAt  time.Time
}

// Primary is the identity the user signed in with most recently. Its profile
// is what apps display.
func (u User) Primary() Identity {
	if len(u.Identities) == 0 {
		return Identity{}
	}
	return u.Identities[0]
}

// Identity is an account at an external identity provider, linked to a user.
// Provider and Subject (the provider's stable user ID, never a username)
// identify it. Login, Name and AvatarURL are refreshed at every sign-in.
type Identity struct {
	Provider  string
	Subject   string
	Login     string
	Name      string
	AvatarURL string
}

// IdentityKey identifies an account at a provider. Subjects are unique only
// within one provider.
type IdentityKey struct {
	Provider string
	Subject  string
}

// Key returns the identity's key.
func (i Identity) Key() IdentityKey { return IdentityKey{Provider: i.Provider, Subject: i.Subject} }

// RolePolicy decides admin status from configured provider identities. Role
// is derived, not stored, so changing the configuration applies at the next
// token refresh.
type RolePolicy struct {
	admins map[IdentityKey]bool
}

// NewRolePolicy builds a policy from the configured admin identities.
func NewRolePolicy(admins []IdentityKey) RolePolicy {
	p := RolePolicy{admins: map[IdentityKey]bool{}}
	for _, k := range admins {
		p.admins[k] = true
	}
	return p
}

// IsAdmin reports whether any of u's identities is a configured admin.
func (p RolePolicy) IsAdmin(u User) bool {
	for _, i := range u.Identities {
		if p.admins[i.Key()] {
			return true
		}
	}
	return false
}
