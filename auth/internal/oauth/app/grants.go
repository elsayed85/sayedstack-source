package app

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
	"github.com/elsayed85/sayedstack-auth/internal/platform/clock"
)

// GrantsDeps wires Grants.
type GrantsDeps struct {
	Store GrantStore
	Tx    Transactor
	Clock clock.Clock
}

// Grants manages a user's sign-ins as a whole: listing them, ending all of
// them, and purging dead ones. Other modules reach oauth data only through
// these use cases, never through its tables.
type Grants struct{ d GrantsDeps }

// NewGrants returns Grants.
func NewGrants(d GrantsDeps) *Grants { return &Grants{d: d} }

// ActiveSignIn is a live refresh-token family: one app the user is signed in to.
type ActiveSignIn struct {
	ClientID string
	Since    time.Time
}

// ActiveSignIns lists the user's live sign-ins, oldest first.
func (g *Grants) ActiveSignIns(ctx context.Context, userID uuid.UUID) ([]ActiveSignIn, error) {
	return g.d.Store.ListActiveFamilies(ctx, userID, g.d.Clock.Now())
}

// RevokeAllForUser ends the user's sessions, refresh-token families and
// unredeemed codes. It joins the caller's transaction, so account deletion
// revokes and deletes atomically. Sessions go first: that waits for any code
// redemption in flight, whose new family the revoke then sees.
func (g *Grants) RevokeAllForUser(ctx context.Context, userID uuid.UUID) error {
	return g.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		if err := g.d.Store.DeleteSessionsForUser(ctx, userID); err != nil {
			return fmt.Errorf("delete sessions: %w", err)
		}
		if err := g.d.Store.RevokeFamiliesForUser(ctx, userID, g.d.Clock.Now(), domain.RevokedAccountGone); err != nil {
			return fmt.Errorf("revoke families: %w", err)
		}
		if err := g.d.Store.DeleteCodesForUser(ctx, userID); err != nil {
			return fmt.Errorf("delete codes: %w", err)
		}
		return nil
	})
}

// Purge deletes expired rows and families dead for longer than
// domain.DeadFamilyRetention. It returns the number of rows deleted.
func (g *Grants) Purge(ctx context.Context) (int64, error) {
	now := g.d.Clock.Now()
	return g.d.Store.Purge(ctx, now, now.Add(-domain.DeadFamilyRetention))
}
