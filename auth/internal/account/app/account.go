package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math/rand/v2"
	"sort"
	"time"

	"github.com/google/uuid"

	"github.com/elsayed85/sayedstack-auth/internal/account/domain"
	"github.com/elsayed85/sayedstack-auth/internal/platform/clock"
)

// Deps wires the account use cases.
type Deps struct {
	Users         Users
	Grants        Grants
	Jobs          JobStore
	Hooks         HookClient
	Tx            Transactor
	Clock         clock.Clock
	DeletionHooks map[string]string // name → URL
	ExportHooks   map[string]string // name → URL with {sub}
	Random        func() float64    // jitter source; nil means math/rand
	Logger        *slog.Logger      // nil means slog.Default()
}

func (d Deps) rnd() float64 {
	if d.Random != nil {
		return d.Random()
	}
	return rand.Float64() //nolint:gosec // jitter, not security
}

func (d Deps) logger() *slog.Logger {
	if d.Logger != nil {
		return d.Logger
	}
	return slog.Default()
}

// Account implements the /v1/me use cases.
type Account struct{ d Deps }

// NewAccount returns the account use cases.
func NewAccount(d Deps) *Account { return &Account{d: d} }

// Me returns the caller's account.
func (a *Account) Me(ctx context.Context, sub uuid.UUID) (UserView, error) {
	return a.d.Users.Get(ctx, sub)
}

// ExportDocument is everything SayedStack stores about a user (GDPR art. 15/20).
type ExportDocument struct {
	ExportedAt time.Time
	Account    UserView
	SignIns    []SignIn
	Services   map[string]json.RawMessage
}

// Export gathers the user's data here and from every export hook. A failing
// hook fails the export: a partial export would look complete to the user.
func (a *Account) Export(ctx context.Context, sub uuid.UUID) (ExportDocument, error) {
	user, err := a.d.Users.Get(ctx, sub)
	if err != nil {
		return ExportDocument{}, err
	}
	now := a.d.Clock.Now()
	signIns, err := a.d.Grants.ActiveSignIns(ctx, sub)
	if err != nil {
		return ExportDocument{}, err
	}
	doc := ExportDocument{ExportedAt: now, Account: user, SignIns: signIns, Services: map[string]json.RawMessage{}}
	for name, url := range a.d.ExportHooks {
		callCtx, cancel := context.WithTimeout(ctx, hookTimeout)
		data, err := a.d.Hooks.ExportUser(callCtx, url, sub)
		cancel()
		if err != nil {
			a.d.logger().Warn("export hook failed", "hook", name, "error", err)
			return ExportDocument{}, fmt.Errorf("%w: %s", ErrExportIncomplete, name)
		}
		doc.Services[name] = data
	}
	return doc, nil
}

// Delete revokes the user's sessions and tokens, removes the user and, in the
// same transaction, records one job per deletion hook, so a crash can never
// delete the account while forgetting to tell other services. Revocation is
// explicit; the database's cascades are only a backstop, so the modules can
// later live in separate databases.
func (a *Account) Delete(ctx context.Context, sub uuid.UUID) error {
	return a.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		if err := a.d.Grants.RevokeAll(ctx, sub); err != nil {
			return fmt.Errorf("revoke sign-ins: %w", err)
		}
		if err := a.d.Users.Delete(ctx, sub); err != nil {
			return err
		}
		now := a.d.Clock.Now()
		names := make([]string, 0, len(a.d.DeletionHooks))
		for name := range a.d.DeletionHooks {
			names = append(names, name)
		}
		sort.Strings(names)
		jobs := make([]domain.DeletionJob, 0, len(names))
		for _, name := range names {
			jobs = append(jobs, domain.DeletionJob{
				ID: uuid.Must(uuid.NewV7()), UserID: sub, Hook: name, NextAttemptAt: now, CreatedAt: now,
			})
		}
		return a.d.Jobs.Enqueue(ctx, jobs)
	})
}

// DeletionWorker delivers deletion jobs with retries.
type DeletionWorker struct{ d Deps }

// NewDeletionWorker returns a worker.
func NewDeletionWorker(d Deps) *DeletionWorker { return &DeletionWorker{d: d} }

const (
	jobsPerRun  = 20
	hookTimeout = 10 * time.Second
	maxErrorLen = 500
)

// RunOnce delivers up to jobsPerRun due jobs, each in its own transaction,
// and returns how many succeeded.
func (w *DeletionWorker) RunOnce(ctx context.Context) (int, error) {
	delivered := 0
	for range jobsPerRun {
		ok, err := w.deliverNext(ctx)
		if errors.Is(err, ErrNoJob) {
			break
		}
		if err != nil {
			return delivered, err
		}
		if ok {
			delivered++
		}
	}
	return delivered, nil
}

func (w *DeletionWorker) deliverNext(ctx context.Context) (bool, error) {
	delivered := false
	err := w.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		now := w.d.Clock.Now()
		job, err := w.d.Jobs.ClaimNext(ctx, now)
		if err != nil {
			return err
		}
		url, ok := w.d.DeletionHooks[job.Hook]
		var callErr error
		if !ok {
			callErr = fmt.Errorf("hook %q is not configured", job.Hook)
		} else {
			callCtx, cancel := context.WithTimeout(ctx, hookTimeout)
			callErr = w.d.Hooks.DeleteUser(callCtx, url, job.UserID)
			cancel()
		}
		if callErr == nil {
			delivered = true
			return w.d.Jobs.MarkDone(ctx, job.ID, now)
		}
		attempts := job.Attempts + 1
		msg := callErr.Error()
		if len(msg) > maxErrorLen {
			msg = msg[:maxErrorLen]
		}
		level := slog.LevelWarn
		if attempts >= domain.AlertAfterAttempts {
			level = slog.LevelError
		}
		w.d.logger().Log(ctx, level, "deletion hook failed", "hook", job.Hook, "job_id", job.ID, "attempts", attempts, "error", msg)
		return w.d.Jobs.MarkFailed(ctx, job.ID, attempts, now.Add(domain.Backoff(attempts, w.d.rnd)), msg)
	})
	return delivered, err
}
