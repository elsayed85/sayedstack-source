// Package postgres implements the account job store on PostgreSQL.
package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/elsayed85/sayedstack-auth/internal/account/adapters/postgres/sqlcgen"
	accountapp "github.com/elsayed85/sayedstack-auth/internal/account/app"
	"github.com/elsayed85/sayedstack-auth/internal/account/domain"
	"github.com/elsayed85/sayedstack-auth/internal/platform/database"
)

// JobStore implements accountapp.JobStore.
type JobStore struct {
	pool *pgxpool.Pool
}

// NewJobStore returns a JobStore over pool.
func NewJobStore(pool *pgxpool.Pool) *JobStore { return &JobStore{pool: pool} }

func (s *JobStore) q(ctx context.Context) *sqlcgen.Queries {
	return sqlcgen.New(database.Executor(ctx, s.pool))
}

// Enqueue implements accountapp.JobStore.
func (s *JobStore) Enqueue(ctx context.Context, jobs []domain.DeletionJob) error {
	q := s.q(ctx)
	for _, j := range jobs {
		if err := q.EnqueueDeletionJob(ctx, sqlcgen.EnqueueDeletionJobParams{
			ID: j.ID, UserID: j.UserID, Hook: j.Hook, NextAttemptAt: j.NextAttemptAt, CreatedAt: j.CreatedAt,
		}); err != nil {
			return err
		}
	}
	return nil
}

func toJob(r sqlcgen.DeletionJob) domain.DeletionJob {
	j := domain.DeletionJob{
		ID: r.ID, UserID: r.UserID, Hook: r.Hook, Attempts: int(r.Attempts),
		NextAttemptAt: r.NextAttemptAt.UTC(), CreatedAt: r.CreatedAt.UTC(),
	}
	if r.LastError != nil {
		j.LastError = *r.LastError
	}
	if r.DoneAt != nil {
		t := r.DoneAt.UTC()
		j.DoneAt = &t
	}
	return j
}

// ClaimNext implements accountapp.JobStore.
func (s *JobStore) ClaimNext(ctx context.Context, now time.Time) (domain.DeletionJob, error) {
	r, err := s.q(ctx).ClaimNextDeletionJob(ctx, now)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.DeletionJob{}, accountapp.ErrNoJob
	}
	if err != nil {
		return domain.DeletionJob{}, err
	}
	return toJob(r), nil
}

// MarkDone implements accountapp.JobStore.
func (s *JobStore) MarkDone(ctx context.Context, id uuid.UUID, at time.Time) error {
	return s.q(ctx).MarkDeletionJobDone(ctx, sqlcgen.MarkDeletionJobDoneParams{ID: id, DoneAt: &at})
}

// MarkFailed implements accountapp.JobStore.
func (s *JobStore) MarkFailed(ctx context.Context, id uuid.UUID, attempts int, next time.Time, lastErr string) error {
	return s.q(ctx).MarkDeletionJobFailed(ctx, sqlcgen.MarkDeletionJobFailedParams{
		ID: id, Attempts: int32(attempts), NextAttemptAt: next, LastError: &lastErr, //nolint:gosec // attempts stays small
	})
}

// List returns a user's jobs ordered by hook name (for operators and tests).
func (s *JobStore) List(ctx context.Context, userID uuid.UUID) ([]domain.DeletionJob, error) {
	rows, err := s.q(ctx).ListDeletionJobs(ctx, userID)
	if err != nil {
		return nil, err
	}
	out := make([]domain.DeletionJob, len(rows))
	for i, r := range rows {
		out[i] = toJob(r)
	}
	return out, nil
}
