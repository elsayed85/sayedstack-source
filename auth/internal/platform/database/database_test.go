package database_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/platform/database"
	"github.com/elsayed85/sayedstack-auth/internal/platform/database/pgtest"
)

func countRows(t *testing.T, pool *pgxpool.Pool, table string) int {
	t.Helper()
	var n int
	require.NoError(t, pool.QueryRow(context.Background(), "SELECT count(*) FROM "+table).Scan(&n))
	return n
}

func TestMigrate_UpDownUp(t *testing.T) {
	ctx := context.Background()
	pool := pgtest.NewEmpty(t)
	require.NoError(t, database.Migrate(ctx, pool, "up"))
	require.Equal(t, 0, countRows(t, pool, "users"))
	require.NoError(t, database.Migrate(ctx, pool, "down"))
	var exists bool
	require.NoError(t, pool.QueryRow(ctx, "SELECT to_regclass('users') IS NOT NULL").Scan(&exists))
	require.False(t, exists)
	require.NoError(t, database.Migrate(ctx, pool, "up"))
}

func TestMigrate_RejectsUnknownDirection(t *testing.T) {
	require.Error(t, database.Migrate(context.Background(), pgtest.NewEmpty(t), "sideways"))
}

func insertUser(ctx context.Context, ex database.DBTX, id uuid.UUID) error {
	_, err := ex.Exec(ctx, "INSERT INTO users (id, created_at, updated_at) VALUES ($1, now(), now())", id)
	return err
}

func TestTransactor_CommitsOnNil(t *testing.T) {
	ctx := context.Background()
	pool := pgtest.New(t)
	tx := database.NewTransactor(pool)
	require.NoError(t, tx.WithinTx(ctx, func(ctx context.Context) error {
		return insertUser(ctx, database.Executor(ctx, pool), uuid.New())
	}))
	require.Equal(t, 1, countRows(t, pool, "users"))
}

func TestTransactor_RollsBackOnError(t *testing.T) {
	ctx := context.Background()
	pool := pgtest.New(t)
	tx := database.NewTransactor(pool)
	boom := errors.New("boom")
	err := tx.WithinTx(ctx, func(ctx context.Context) error {
		require.NoError(t, insertUser(ctx, database.Executor(ctx, pool), uuid.New()))
		return boom
	})
	require.ErrorIs(t, err, boom)
	require.Equal(t, 0, countRows(t, pool, "users"))
}

func TestTransactor_NestedCallReusesTx(t *testing.T) {
	ctx := context.Background()
	pool := pgtest.New(t)
	tx := database.NewTransactor(pool)
	err := tx.WithinTx(ctx, func(ctx context.Context) error {
		require.NoError(t, tx.WithinTx(ctx, func(ctx context.Context) error {
			return insertUser(ctx, database.Executor(ctx, pool), uuid.New())
		}))
		return errors.New("outer fails")
	})
	require.Error(t, err)
	require.Equal(t, 0, countRows(t, pool, "users"), "inner work must roll back with the outer tx")
}

func TestDeleteUser_CascadesToSessionsCodesFamilies(t *testing.T) {
	ctx := context.Background()
	pool := pgtest.New(t)
	user, session, family := uuid.New(), uuid.New(), uuid.New()
	now := time.Now()
	exec := func(sql string, args ...any) {
		_, err := pool.Exec(ctx, sql, args...)
		require.NoError(t, err)
	}
	require.NoError(t, insertUser(ctx, pool, user))
	exec(`INSERT INTO identities (provider, subject, user_id, login, created_at, updated_at) VALUES ('github', '1', $1, 'x', $2, $2)`, user, now)
	exec(`INSERT INTO auth_sessions (id, token_hash, user_id, created_at, expires_at) VALUES ($1, 's', $2, $3, $3)`, session, user, now)
	exec(`INSERT INTO refresh_token_families (id, user_id, client_id, session_id, scope, audience, created_at, expires_at)
	      VALUES ($1, $2, 'web', $3, '{}', '{}', $4, $4)`, family, user, session, now)
	exec(`INSERT INTO refresh_tokens (id, family_id, token_hash, issued_at, expires_at) VALUES ($1, $2, 'r', $3, $3)`, uuid.New(), family, now)
	exec(`INSERT INTO authorization_codes (id, code_hash, client_id, redirect_uri, code_challenge, scope, audience, user_id, session_id, family_id, created_at, expires_at)
	      VALUES ($1, 'c', 'web', 'u', 'ch', '{}', '{}', $2, $3, $4, $5, $5)`, uuid.New(), user, session, family, now)

	exec(`DELETE FROM users WHERE id = $1`, user)

	for _, table := range []string{"identities", "auth_sessions", "refresh_token_families", "refresh_tokens", "authorization_codes"} {
		require.Equal(t, 0, countRows(t, pool, table), table)
	}
}
