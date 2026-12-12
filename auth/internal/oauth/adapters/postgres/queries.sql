-- Authorization requests ------------------------------------------------------

-- name: CreateRequest :exec
INSERT INTO authorization_requests (id, client_id, redirect_uri, code_challenge, client_state, scope, resource, created_at, expires_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9);

-- name: GetRequest :one
SELECT * FROM authorization_requests WHERE id = $1;

-- name: AttachLogin :execrows
UPDATE authorization_requests
SET provider = sqlc.arg(provider), login_state_hash = sqlc.arg(login_state_hash), provider_verifier = sqlc.arg(provider_verifier)
WHERE id = sqlc.arg(id);

-- name: ConsumeRequestByLoginState :one
-- Deleting on read makes the callback single use: a replayed URL finds nothing.
DELETE FROM authorization_requests WHERE login_state_hash = $1 RETURNING *;

-- Sessions ---------------------------------------------------------------------

-- name: CreateSession :exec
INSERT INTO auth_sessions (id, token_hash, user_id, created_at, expires_at) VALUES ($1, $2, $3, $4, $5);

-- name: FindSession :one
SELECT id, user_id, created_at, expires_at FROM auth_sessions WHERE token_hash = $1;

-- Lock order everywhere: auth_sessions before authorization_codes. Logout
-- locks the session row first; code redemption peeks at the code, locks the
-- session FOR SHARE, then locks the code. So they serialise without deadlock.

-- name: LockSessionForLogout :one
SELECT id, user_id, created_at, expires_at FROM auth_sessions WHERE token_hash = $1 FOR UPDATE;

-- name: ShareLockSession :one
SELECT id FROM auth_sessions WHERE id = $1 FOR SHARE;

-- name: DeleteSession :one
DELETE FROM auth_sessions WHERE token_hash = $1 RETURNING id, user_id, created_at, expires_at;

-- Authorization codes ------------------------------------------------------------

-- name: CreateCode :exec
INSERT INTO authorization_codes (id, code_hash, client_id, redirect_uri, code_challenge, scope, audience, user_id, session_id, created_at, expires_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11);

-- name: PeekCodeSession :one
SELECT session_id FROM authorization_codes WHERE code_hash = $1;

-- name: LockCode :one
SELECT id, client_id, redirect_uri, code_challenge, scope, audience, user_id, session_id, family_id, created_at, expires_at, used_at
FROM authorization_codes WHERE code_hash = $1 FOR UPDATE;

-- name: MarkCodeUsed :exec
UPDATE authorization_codes SET used_at = sqlc.arg(used_at), family_id = sqlc.arg(family_id) WHERE id = sqlc.arg(id);

-- Refresh token families and tokens -----------------------------------------------

-- name: CreateFamily :exec
INSERT INTO refresh_token_families (id, user_id, client_id, session_id, scope, audience, created_at, expires_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8);

-- name: LockFamily :one
SELECT id, user_id, client_id, session_id, scope, audience, created_at, expires_at, revoked_at
FROM refresh_token_families WHERE id = $1 FOR UPDATE;

-- name: RevokeFamily :exec
UPDATE refresh_token_families SET revoked_at = sqlc.arg(revoked_at), revoked_reason = sqlc.arg(reason)
WHERE id = sqlc.arg(id) AND revoked_at IS NULL;

-- name: RevokeFamiliesBySession :exec
UPDATE refresh_token_families SET revoked_at = sqlc.arg(revoked_at), revoked_reason = sqlc.arg(reason)
WHERE session_id = sqlc.arg(session_id) AND revoked_at IS NULL;

-- name: CreateRefreshToken :exec
INSERT INTO refresh_tokens (id, family_id, token_hash, parent_id, issued_at, expires_at) VALUES ($1, $2, $3, $4, $5, $6);

-- name: LockRefreshToken :one
SELECT id, family_id, parent_id, issued_at, expires_at, rotated_at, successor_id
FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE;

-- name: MarkRotated :exec
UPDATE refresh_tokens SET rotated_at = sqlc.arg(rotated_at), successor_id = sqlc.arg(successor_id) WHERE id = sqlc.arg(id);

-- Ending everything for one user (account deletion) ---------------------------------

-- name: DeleteSessionsForUser :exec
DELETE FROM auth_sessions WHERE user_id = $1;

-- name: RevokeFamiliesForUser :exec
UPDATE refresh_token_families SET revoked_at = sqlc.arg(revoked_at), revoked_reason = sqlc.arg(reason)
WHERE user_id = sqlc.arg(user_id) AND revoked_at IS NULL;

-- name: DeleteCodesForUser :exec
DELETE FROM authorization_codes WHERE user_id = $1;

-- name: ListActiveFamiliesForUser :many
SELECT client_id, created_at FROM refresh_token_families
WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > sqlc.arg(now)::timestamptz ORDER BY created_at;

-- Cleanup -------------------------------------------------------------------------

-- name: DeleteExpiredRequests :execrows
DELETE FROM authorization_requests WHERE expires_at < $1;

-- name: DeleteExpiredCodes :execrows
DELETE FROM authorization_codes WHERE expires_at < $1;

-- name: DeleteExpiredSessions :execrows
DELETE FROM auth_sessions WHERE expires_at < $1;

-- name: DeleteDeadFamilies :execrows
-- Families that expired or were revoked before the cutoff
-- (domain.DeadFamilyRetention ago); their tokens cascade.
DELETE FROM refresh_token_families
WHERE expires_at < sqlc.arg(before)::timestamptz OR revoked_at < sqlc.arg(before)::timestamptz;
