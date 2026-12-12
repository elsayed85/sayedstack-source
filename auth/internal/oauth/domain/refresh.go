package domain

import (
	"time"

	"github.com/google/uuid"
)

// Family is a chain of refresh tokens descended from one authorization code.
// Revoking the family kills every token in it.
type Family struct {
	ID        uuid.UUID
	UserID    uuid.UUID
	SessionID uuid.NullUUID
	ClientID  string
	Scope     ScopeSet
	Audience  []string
	CreatedAt time.Time
	ExpiresAt time.Time
	RevokedAt *time.Time
}

// RefreshToken is one link in a family. Only its hash is stored.
type RefreshToken struct {
	ID          uuid.UUID
	FamilyID    uuid.UUID
	ParentID    uuid.NullUUID
	SuccessorID uuid.UUID // set once rotated
	IssuedAt    time.Time
	ExpiresAt   time.Time
	RotatedAt   *time.Time
}

// Decision is what to do with a presented refresh token.
type Decision int

// Refresh decisions.
const (
	// DecisionInvalid: reject with invalid_grant and change nothing.
	DecisionInvalid Decision = iota
	// DecisionRotate: issue a successor and mark this token rotated.
	DecisionRotate
	// DecisionReplayInGrace: the token was rotated less than RefreshGrace
	// ago; return the same successor (two tabs or a prefetch raced).
	DecisionReplayInGrace
	// DecisionReuseDetected: a spent token came back after the grace window.
	// Someone else may hold the chain; revoke the whole family.
	DecisionReuseDetected
)

// DecideRefresh applies the rotation rules (design §6.3, RFC 9700 §4.14.2).
func DecideRefresh(t RefreshToken, f Family, now time.Time) Decision {
	if f.RevokedAt != nil || !now.Before(f.ExpiresAt) {
		return DecisionInvalid
	}
	if t.RotatedAt != nil {
		if now.Sub(*t.RotatedAt) <= RefreshGrace {
			return DecisionReplayInGrace
		}
		return DecisionReuseDetected
	}
	if !now.Before(t.ExpiresAt) {
		return DecisionInvalid
	}
	return DecisionRotate
}

// NextExpiry is a new token's expiry: RefreshTokenTTL from now, capped by the family.
func NextExpiry(f Family, now time.Time) time.Time {
	exp := now.Add(RefreshTokenTTL)
	if f.ExpiresAt.Before(exp) {
		return f.ExpiresAt
	}
	return exp
}
