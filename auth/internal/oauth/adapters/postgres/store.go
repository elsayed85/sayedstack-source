// Package postgres implements the oauth module's stores on PostgreSQL.
package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/elsayed85/sayedstack-auth/internal/oauth/adapters/postgres/sqlcgen"
	oauthapp "github.com/elsayed85/sayedstack-auth/internal/oauth/app"
	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
	"github.com/elsayed85/sayedstack-auth/internal/platform/database"
)

// Store implements every oauth store port. Each call joins the transaction
// carried in ctx, if any.
type Store struct {
	pool *pgxpool.Pool
}

// NewStore returns a Store over pool.
func NewStore(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

func (s *Store) q(ctx context.Context) *sqlcgen.Queries {
	return sqlcgen.New(database.Executor(ctx, s.pool))
}

func notFound(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return oauthapp.ErrNotFound
	}
	return err
}

func ptr[T any](v T) *T { return &v }

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func utc(t *time.Time) *time.Time {
	if t == nil {
		return nil
	}
	u := t.UTC()
	return &u
}

// --- requests ---

// CreateRequest implements oauthapp.RequestStore.
func (s *Store) CreateRequest(ctx context.Context, p domain.PendingAuthorization) error {
	return s.q(ctx).CreateRequest(ctx, sqlcgen.CreateRequestParams{
		ID: p.ID, ClientID: p.ClientID, RedirectUri: p.RedirectURI, CodeChallenge: p.CodeChallenge,
		ClientState: p.State, Scope: p.Scope.Strings(), Resource: p.Resource, CreatedAt: p.CreatedAt, ExpiresAt: p.ExpiresAt,
	})
}

func toPending(r sqlcgen.AuthorizationRequest) domain.PendingAuthorization {
	return domain.PendingAuthorization{
		ID: r.ID, ClientID: r.ClientID, RedirectURI: r.RedirectUri, CodeChallenge: r.CodeChallenge,
		State: r.ClientState, Scope: domain.ScopesOf(r.Scope), Resource: r.Resource,
		Provider: deref(r.Provider), ProviderVerifier: deref(r.ProviderVerifier),
		CreatedAt: r.CreatedAt.UTC(), ExpiresAt: r.ExpiresAt.UTC(),
	}
}

// GetRequest implements oauthapp.RequestStore.
func (s *Store) GetRequest(ctx context.Context, id uuid.UUID) (domain.PendingAuthorization, error) {
	r, err := s.q(ctx).GetRequest(ctx, id)
	if err != nil {
		return domain.PendingAuthorization{}, notFound(err)
	}
	return toPending(r), nil
}

// AttachLogin implements oauthapp.RequestStore.
func (s *Store) AttachLogin(ctx context.Context, id uuid.UUID, provider string, stateHash []byte, verifier string) error {
	n, err := s.q(ctx).AttachLogin(ctx, sqlcgen.AttachLoginParams{ID: id, Provider: &provider, LoginStateHash: stateHash, ProviderVerifier: &verifier})
	if err != nil {
		return err
	}
	if n == 0 {
		return oauthapp.ErrNotFound
	}
	return nil
}

// ConsumeRequestByLoginState implements oauthapp.RequestStore.
func (s *Store) ConsumeRequestByLoginState(ctx context.Context, stateHash []byte) (domain.PendingAuthorization, error) {
	r, err := s.q(ctx).ConsumeRequestByLoginState(ctx, stateHash)
	if err != nil {
		return domain.PendingAuthorization{}, notFound(err)
	}
	return toPending(r), nil
}

// --- sessions ---

// CreateSession implements oauthapp.SessionStore.
func (s *Store) CreateSession(ctx context.Context, sess domain.Session, tokenHash []byte) error {
	return s.q(ctx).CreateSession(ctx, sqlcgen.CreateSessionParams{
		ID: sess.ID, TokenHash: tokenHash, UserID: sess.UserID, CreatedAt: sess.CreatedAt, ExpiresAt: sess.ExpiresAt,
	})
}

// FindSession implements oauthapp.SessionStore.
func (s *Store) FindSession(ctx context.Context, tokenHash []byte) (domain.Session, error) {
	r, err := s.q(ctx).FindSession(ctx, tokenHash)
	if err != nil {
		return domain.Session{}, notFound(err)
	}
	return domain.Session{ID: r.ID, UserID: r.UserID, CreatedAt: r.CreatedAt.UTC(), ExpiresAt: r.ExpiresAt.UTC()}, nil
}

// LockSessionForLogout implements oauthapp.SessionStore.
func (s *Store) LockSessionForLogout(ctx context.Context, tokenHash []byte) (domain.Session, error) {
	r, err := s.q(ctx).LockSessionForLogout(ctx, tokenHash)
	if err != nil {
		return domain.Session{}, notFound(err)
	}
	return domain.Session{ID: r.ID, UserID: r.UserID, CreatedAt: r.CreatedAt.UTC(), ExpiresAt: r.ExpiresAt.UTC()}, nil
}

// ShareLockSession implements oauthapp.SessionStore.
func (s *Store) ShareLockSession(ctx context.Context, id uuid.UUID) error {
	_, err := s.q(ctx).ShareLockSession(ctx, id)
	return notFound(err)
}

// DeleteSession implements oauthapp.SessionStore.
func (s *Store) DeleteSession(ctx context.Context, tokenHash []byte) (domain.Session, error) {
	r, err := s.q(ctx).DeleteSession(ctx, tokenHash)
	if err != nil {
		return domain.Session{}, notFound(err)
	}
	return domain.Session{ID: r.ID, UserID: r.UserID, CreatedAt: r.CreatedAt.UTC(), ExpiresAt: r.ExpiresAt.UTC()}, nil
}

// --- codes ---

// CreateCode implements oauthapp.CodeStore.
func (s *Store) CreateCode(ctx context.Context, c domain.Code, codeHash []byte) error {
	return s.q(ctx).CreateCode(ctx, sqlcgen.CreateCodeParams{
		ID: c.ID, CodeHash: codeHash, ClientID: c.ClientID, RedirectUri: c.RedirectURI, CodeChallenge: c.CodeChallenge,
		Scope: c.Scope.Strings(), Audience: c.Audience, UserID: c.UserID, SessionID: c.SessionID,
		CreatedAt: c.CreatedAt, ExpiresAt: c.ExpiresAt,
	})
}

// PeekCodeSession implements oauthapp.CodeStore.
func (s *Store) PeekCodeSession(ctx context.Context, codeHash []byte) (uuid.NullUUID, error) {
	id, err := s.q(ctx).PeekCodeSession(ctx, codeHash)
	if err != nil {
		return uuid.NullUUID{}, notFound(err)
	}
	return id, nil
}

// LockCode implements oauthapp.CodeStore.
func (s *Store) LockCode(ctx context.Context, codeHash []byte) (domain.Code, error) {
	r, err := s.q(ctx).LockCode(ctx, codeHash)
	if err != nil {
		return domain.Code{}, notFound(err)
	}
	return domain.Code{
		ID: r.ID, ClientID: r.ClientID, RedirectURI: r.RedirectUri, CodeChallenge: r.CodeChallenge,
		Scope: domain.ScopesOf(r.Scope), Audience: r.Audience, UserID: r.UserID, SessionID: r.SessionID,
		FamilyID: r.FamilyID, CreatedAt: r.CreatedAt.UTC(), ExpiresAt: r.ExpiresAt.UTC(), UsedAt: utc(r.UsedAt),
	}, nil
}

// MarkCodeUsed implements oauthapp.CodeStore.
func (s *Store) MarkCodeUsed(ctx context.Context, id uuid.UUID, usedAt time.Time, familyID uuid.UUID) error {
	return s.q(ctx).MarkCodeUsed(ctx, sqlcgen.MarkCodeUsedParams{ID: id, UsedAt: &usedAt, FamilyID: uuid.NullUUID{UUID: familyID, Valid: true}})
}

// --- families and refresh tokens ---

// CreateFamily implements oauthapp.TokenStore.
func (s *Store) CreateFamily(ctx context.Context, f domain.Family) error {
	return s.q(ctx).CreateFamily(ctx, sqlcgen.CreateFamilyParams{
		ID: f.ID, UserID: f.UserID, ClientID: f.ClientID, SessionID: f.SessionID,
		Scope: f.Scope.Strings(), Audience: f.Audience, CreatedAt: f.CreatedAt, ExpiresAt: f.ExpiresAt,
	})
}

// LockFamily implements oauthapp.TokenStore.
func (s *Store) LockFamily(ctx context.Context, id uuid.UUID) (domain.Family, error) {
	r, err := s.q(ctx).LockFamily(ctx, id)
	if err != nil {
		return domain.Family{}, notFound(err)
	}
	return domain.Family{
		ID: r.ID, UserID: r.UserID, ClientID: r.ClientID, SessionID: r.SessionID,
		Scope: domain.ScopesOf(r.Scope), Audience: r.Audience,
		CreatedAt: r.CreatedAt.UTC(), ExpiresAt: r.ExpiresAt.UTC(), RevokedAt: utc(r.RevokedAt),
	}, nil
}

// RevokeFamily implements oauthapp.TokenStore.
func (s *Store) RevokeFamily(ctx context.Context, id uuid.UUID, at time.Time, reason domain.RevocationReason) error {
	return s.q(ctx).RevokeFamily(ctx, sqlcgen.RevokeFamilyParams{ID: id, RevokedAt: &at, Reason: ptr(string(reason))})
}

// RevokeFamiliesBySession implements oauthapp.TokenStore.
func (s *Store) RevokeFamiliesBySession(ctx context.Context, sessionID uuid.UUID, at time.Time, reason domain.RevocationReason) error {
	return s.q(ctx).RevokeFamiliesBySession(ctx, sqlcgen.RevokeFamiliesBySessionParams{
		SessionID: uuid.NullUUID{UUID: sessionID, Valid: true}, RevokedAt: &at, Reason: ptr(string(reason)),
	})
}

// CreateRefreshToken implements oauthapp.TokenStore.
func (s *Store) CreateRefreshToken(ctx context.Context, t domain.RefreshToken, tokenHash []byte) error {
	return s.q(ctx).CreateRefreshToken(ctx, sqlcgen.CreateRefreshTokenParams{
		ID: t.ID, FamilyID: t.FamilyID, TokenHash: tokenHash, ParentID: t.ParentID, IssuedAt: t.IssuedAt, ExpiresAt: t.ExpiresAt,
	})
}

// LockRefreshToken implements oauthapp.TokenStore.
func (s *Store) LockRefreshToken(ctx context.Context, tokenHash []byte) (domain.RefreshToken, error) {
	r, err := s.q(ctx).LockRefreshToken(ctx, tokenHash)
	if err != nil {
		return domain.RefreshToken{}, notFound(err)
	}
	return domain.RefreshToken{
		ID: r.ID, FamilyID: r.FamilyID, ParentID: r.ParentID, SuccessorID: r.SuccessorID.UUID,
		IssuedAt: r.IssuedAt.UTC(), ExpiresAt: r.ExpiresAt.UTC(), RotatedAt: utc(r.RotatedAt),
	}, nil
}

// MarkRotated implements oauthapp.TokenStore.
func (s *Store) MarkRotated(ctx context.Context, id uuid.UUID, at time.Time, successorID uuid.UUID) error {
	return s.q(ctx).MarkRotated(ctx, sqlcgen.MarkRotatedParams{ID: id, RotatedAt: &at, SuccessorID: uuid.NullUUID{UUID: successorID, Valid: true}})
}

// ListActiveFamilies implements oauthapp.GrantStore.
func (s *Store) ListActiveFamilies(ctx context.Context, userID uuid.UUID, now time.Time) ([]oauthapp.ActiveSignIn, error) {
	rows, err := s.q(ctx).ListActiveFamiliesForUser(ctx, sqlcgen.ListActiveFamiliesForUserParams{UserID: userID, Now: now})
	if err != nil {
		return nil, err
	}
	out := make([]oauthapp.ActiveSignIn, len(rows))
	for i, r := range rows {
		out[i] = oauthapp.ActiveSignIn{ClientID: r.ClientID, Since: r.CreatedAt.UTC()}
	}
	return out, nil
}

// DeleteSessionsForUser implements oauthapp.GrantStore.
func (s *Store) DeleteSessionsForUser(ctx context.Context, userID uuid.UUID) error {
	return s.q(ctx).DeleteSessionsForUser(ctx, userID)
}

// RevokeFamiliesForUser implements oauthapp.GrantStore.
func (s *Store) RevokeFamiliesForUser(ctx context.Context, userID uuid.UUID, at time.Time, reason domain.RevocationReason) error {
	return s.q(ctx).RevokeFamiliesForUser(ctx, sqlcgen.RevokeFamiliesForUserParams{UserID: userID, RevokedAt: &at, Reason: ptr(string(reason))})
}

// DeleteCodesForUser implements oauthapp.GrantStore.
func (s *Store) DeleteCodesForUser(ctx context.Context, userID uuid.UUID) error {
	return s.q(ctx).DeleteCodesForUser(ctx, userID)
}

// Purge implements oauthapp.GrantStore.
func (s *Store) Purge(ctx context.Context, now, deadBefore time.Time) (int64, error) {
	q := s.q(ctx)
	var total int64
	for _, del := range []func() (int64, error){
		func() (int64, error) { return q.DeleteExpiredRequests(ctx, now) },
		func() (int64, error) { return q.DeleteExpiredCodes(ctx, now) },
		func() (int64, error) { return q.DeleteExpiredSessions(ctx, now) },
		func() (int64, error) { return q.DeleteDeadFamilies(ctx, deadBefore) },
	} {
		n, err := del()
		if err != nil {
			return total, err
		}
		total += n
	}
	return total, nil
}
