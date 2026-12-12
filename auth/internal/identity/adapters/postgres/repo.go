// Package postgres implements the identity repository on PostgreSQL.
package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/elsayed85/sayedstack-auth/internal/identity/adapters/postgres/sqlcgen"
	"github.com/elsayed85/sayedstack-auth/internal/identity/domain"
	"github.com/elsayed85/sayedstack-auth/internal/platform/database"
)

// UserRepository implements app.UserRepository.
type UserRepository struct {
	pool *pgxpool.Pool
	tx   *database.Transactor
}

// NewUserRepository returns a repository over pool.
func NewUserRepository(pool *pgxpool.Pool, tx *database.Transactor) *UserRepository {
	return &UserRepository{pool: pool, tx: tx}
}

func (r *UserRepository) q(ctx context.Context) *sqlcgen.Queries {
	return sqlcgen.New(database.Executor(ctx, r.pool))
}

var errLostRace = errors.New("identity created concurrently")

// UpsertByIdentity implements app.UserRepository. If two first sign-ins for
// the same account race, the loser's transaction rolls back and it retries
// once, finding the winner's user.
func (r *UserRepository) UpsertByIdentity(ctx context.Context, i domain.Identity, newID uuid.UUID, now time.Time) (domain.User, error) {
	var user domain.User
	attempt := func() error {
		return r.tx.WithinTx(ctx, func(ctx context.Context) error {
			q := r.q(ctx)
			id, err := q.FindUserIDByIdentity(ctx, sqlcgen.FindUserIDByIdentityParams{Provider: i.Provider, Subject: i.Subject})
			switch {
			case errors.Is(err, pgx.ErrNoRows):
				id = newID
				if err := q.InsertUser(ctx, sqlcgen.InsertUserParams{ID: id, Now: now}); err != nil {
					return err
				}
				n, err := q.InsertIdentity(ctx, sqlcgen.InsertIdentityParams{
					Provider: i.Provider, Subject: i.Subject, UserID: id,
					Login: i.Login, Name: i.Name, AvatarUrl: i.AvatarURL, Now: now,
				})
				if err != nil {
					return err
				}
				if n == 0 {
					return errLostRace
				}
			case err != nil:
				return err
			default:
				if err := q.UpdateIdentity(ctx, sqlcgen.UpdateIdentityParams{
					Provider: i.Provider, Subject: i.Subject, Login: i.Login, Name: i.Name, AvatarUrl: i.AvatarURL, Now: now,
				}); err != nil {
					return err
				}
				if err := q.TouchUser(ctx, sqlcgen.TouchUserParams{ID: id, Now: now}); err != nil {
					return err
				}
			}
			user, err = r.Get(ctx, id)
			return err
		})
	}
	err := attempt()
	if errors.Is(err, errLostRace) {
		err = attempt()
	}
	if err != nil {
		return domain.User{}, fmt.Errorf("upsert user: %w", err)
	}
	return user, nil
}

// Get implements app.UserRepository.
func (r *UserRepository) Get(ctx context.Context, id uuid.UUID) (domain.User, error) {
	q := r.q(ctx)
	row, err := q.GetUser(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.User{}, domain.ErrUserNotFound
	}
	if err != nil {
		return domain.User{}, fmt.Errorf("get user: %w", err)
	}
	rows, err := q.ListIdentities(ctx, id)
	if err != nil {
		return domain.User{}, fmt.Errorf("list identities: %w", err)
	}
	idents := make([]domain.Identity, len(rows))
	for n, i := range rows {
		idents[n] = domain.Identity{Provider: i.Provider, Subject: i.Subject, Login: i.Login, Name: i.Name, AvatarURL: i.AvatarUrl}
	}
	return domain.User{ID: row.ID, Identities: idents, CreatedAt: row.CreatedAt.UTC(), UpdatedAt: row.UpdatedAt.UTC()}, nil
}

// Delete implements app.UserRepository.
func (r *UserRepository) Delete(ctx context.Context, id uuid.UUID) error {
	n, err := r.q(ctx).DeleteUser(ctx, id)
	if err != nil {
		return fmt.Errorf("delete user: %w", err)
	}
	if n == 0 {
		return domain.ErrUserNotFound
	}
	return nil
}
