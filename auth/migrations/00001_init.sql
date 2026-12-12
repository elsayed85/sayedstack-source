-- +goose Up
-- Fail fast instead of queueing behind a lock and stalling the live service.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE TABLE users (
    id         uuid PRIMARY KEY,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL
);

-- Accounts at external identity providers (GitHub in v1). subject is the
-- provider's stable user ID (GitHub's numeric ID as text), never a username.
-- One account per provider per user.
CREATE TABLE identities (
    provider   text NOT NULL,
    subject    text NOT NULL,
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    login      text NOT NULL,
    name       text NOT NULL DEFAULT '',
    avatar_url text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    PRIMARY KEY (provider, subject),
    UNIQUE (user_id, provider)
);

CREATE TABLE auth_sessions (
    id         uuid PRIMARY KEY,
    token_hash bytea NOT NULL UNIQUE,
    user_id    uuid  NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE INDEX auth_sessions_user_id_idx ON auth_sessions (user_id);
CREATE INDEX auth_sessions_expires_at_idx ON auth_sessions (expires_at);

-- A validated /authorize request waiting for the user to finish signing in.
CREATE TABLE authorization_requests (
    id                uuid PRIMARY KEY,
    client_id         text   NOT NULL,
    redirect_uri      text   NOT NULL,
    code_challenge    text   NOT NULL,
    client_state      text   NOT NULL DEFAULT '',
    scope             text[] NOT NULL,
    resource          text   NOT NULL DEFAULT '',
    provider          text,
    login_state_hash  bytea UNIQUE,
    provider_verifier text,
    created_at        timestamptz NOT NULL,
    expires_at        timestamptz NOT NULL
);
CREATE INDEX authorization_requests_expires_at_idx ON authorization_requests (expires_at);

CREATE TABLE refresh_token_families (
    id             uuid PRIMARY KEY,
    user_id        uuid   NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    client_id      text   NOT NULL,
    session_id     uuid REFERENCES auth_sessions (id) ON DELETE SET NULL,
    scope          text[] NOT NULL,
    audience       text[] NOT NULL,
    created_at     timestamptz NOT NULL,
    expires_at     timestamptz NOT NULL,
    revoked_at     timestamptz,
    revoked_reason text
);
CREATE INDEX refresh_token_families_user_id_idx ON refresh_token_families (user_id);
CREATE INDEX refresh_token_families_session_id_idx ON refresh_token_families (session_id);
CREATE INDEX refresh_token_families_expires_at_idx ON refresh_token_families (expires_at);

CREATE TABLE refresh_tokens (
    id           uuid PRIMARY KEY,
    family_id    uuid  NOT NULL REFERENCES refresh_token_families (id) ON DELETE CASCADE,
    token_hash   bytea NOT NULL UNIQUE,
    parent_id    uuid,
    issued_at    timestamptz NOT NULL,
    expires_at   timestamptz NOT NULL,
    rotated_at   timestamptz,
    successor_id uuid
);
CREATE INDEX refresh_tokens_family_id_idx ON refresh_tokens (family_id);

CREATE TABLE authorization_codes (
    id             uuid PRIMARY KEY,
    code_hash      bytea  NOT NULL UNIQUE,
    client_id      text   NOT NULL,
    redirect_uri   text   NOT NULL,
    code_challenge text   NOT NULL,
    scope          text[] NOT NULL,
    audience       text[] NOT NULL,
    user_id        uuid   NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    session_id     uuid REFERENCES auth_sessions (id) ON DELETE SET NULL,
    family_id      uuid REFERENCES refresh_token_families (id) ON DELETE SET NULL,
    created_at     timestamptz NOT NULL,
    expires_at     timestamptz NOT NULL,
    used_at        timestamptz
);
CREATE INDEX authorization_codes_user_id_idx ON authorization_codes (user_id);
CREATE INDEX authorization_codes_session_id_idx ON authorization_codes (session_id);
CREATE INDEX authorization_codes_family_id_idx ON authorization_codes (family_id);
CREATE INDEX authorization_codes_expires_at_idx ON authorization_codes (expires_at);

-- Work owed to other services after an account is deleted. No foreign key:
-- the user row is gone by the time these run.
CREATE TABLE deletion_jobs (
    id              uuid PRIMARY KEY,
    user_id         uuid    NOT NULL,
    hook            text    NOT NULL,
    attempts        integer NOT NULL DEFAULT 0,
    next_attempt_at timestamptz NOT NULL,
    last_error      text,
    created_at      timestamptz NOT NULL,
    done_at         timestamptz,
    UNIQUE (user_id, hook)
);
CREATE INDEX deletion_jobs_due_idx ON deletion_jobs (next_attempt_at) WHERE done_at IS NULL;

-- +goose Down
DROP TABLE deletion_jobs;
DROP TABLE authorization_codes;
DROP TABLE refresh_tokens;
DROP TABLE refresh_token_families;
DROP TABLE authorization_requests;
DROP TABLE auth_sessions;
DROP TABLE identities;
DROP TABLE users;
