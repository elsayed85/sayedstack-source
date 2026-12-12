// Package domain holds the account rules: deletion jobs owed to other
// services and how often to retry them.
package domain

import (
	"time"

	"github.com/google/uuid"
)

// DeletionJob is one service that still has to forget a deleted user.
type DeletionJob struct {
	ID            uuid.UUID
	UserID        uuid.UUID
	Hook          string // configured hook name, e.g. "content"
	Attempts      int
	NextAttemptAt time.Time
	LastError     string
	CreatedAt     time.Time
	DoneAt        *time.Time
}

// AlertAfterAttempts is when a failing hook starts logging at error level,
// which reaches the platform's alerting.
const AlertAfterAttempts = 5

const (
	backoffBase = time.Minute
	backoffCap  = 6 * time.Hour
)

// Backoff is the delay before the next attempt after `attempts` failures:
// one minute doubling to a six-hour cap, with ±20 % jitter so many jobs
// failing together do not retry in lockstep. rnd returns [0, 1).
func Backoff(attempts int, rnd func() float64) time.Duration {
	d := backoffBase
	for i := 1; i < attempts && d < backoffCap; i++ {
		d *= 2
	}
	if d > backoffCap {
		d = backoffCap
	}
	jitter := 0.8 + 0.4*rnd()
	return time.Duration(float64(d) * jitter)
}
