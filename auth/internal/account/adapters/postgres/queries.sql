-- name: EnqueueDeletionJob :exec
INSERT INTO deletion_jobs (id, user_id, hook, next_attempt_at, created_at)
VALUES ($1, $2, $3, $4, $5)
ON CONFLICT (user_id, hook) DO NOTHING;

-- name: ClaimNextDeletionJob :one
-- SKIP LOCKED lets several workers (or a worker and a slow previous run)
-- share the queue without delivering the same job twice at once.
SELECT * FROM deletion_jobs
WHERE done_at IS NULL AND next_attempt_at <= $1
ORDER BY next_attempt_at
LIMIT 1
FOR UPDATE SKIP LOCKED;

-- name: MarkDeletionJobDone :exec
UPDATE deletion_jobs SET done_at = sqlc.arg(done_at), attempts = attempts + 1, last_error = NULL WHERE id = sqlc.arg(id);

-- name: MarkDeletionJobFailed :exec
UPDATE deletion_jobs
SET attempts = sqlc.arg(attempts), next_attempt_at = sqlc.arg(next_attempt_at), last_error = sqlc.arg(last_error)
WHERE id = sqlc.arg(id);

-- name: ListDeletionJobs :many
SELECT * FROM deletion_jobs WHERE user_id = $1 ORDER BY hook;
