-- name: FindUserIDByIdentity :one
SELECT user_id FROM identities WHERE provider = $1 AND subject = $2;

-- name: InsertUser :exec
INSERT INTO users (id, created_at, updated_at) VALUES (sqlc.arg(id), sqlc.arg(now), sqlc.arg(now));

-- name: InsertIdentity :execrows
-- Zero rows means another request created this identity first.
INSERT INTO identities (provider, subject, user_id, login, name, avatar_url, created_at, updated_at)
VALUES (sqlc.arg(provider), sqlc.arg(subject), sqlc.arg(user_id), sqlc.arg(login), sqlc.arg(name), sqlc.arg(avatar_url), sqlc.arg(now), sqlc.arg(now))
ON CONFLICT (provider, subject) DO NOTHING;

-- name: UpdateIdentity :exec
UPDATE identities
SET login = sqlc.arg(login), name = sqlc.arg(name), avatar_url = sqlc.arg(avatar_url), updated_at = sqlc.arg(now)
WHERE provider = sqlc.arg(provider) AND subject = sqlc.arg(subject);

-- name: TouchUser :exec
UPDATE users SET updated_at = sqlc.arg(now) WHERE id = sqlc.arg(id);

-- name: GetUser :one
SELECT id, created_at, updated_at FROM users WHERE id = $1;

-- name: ListIdentities :many
-- Most recently used first: the first one is the user's primary profile.
SELECT provider, subject, login, name, avatar_url
FROM identities WHERE user_id = $1
ORDER BY updated_at DESC, provider;

-- name: DeleteUser :execrows
DELETE FROM users WHERE id = $1;
