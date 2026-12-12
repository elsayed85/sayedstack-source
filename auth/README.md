# sayedstack-auth

The OAuth 2.1 authorization server for SayedStack, at `https://auth.sayedstack.com`. Every SayedStack app
signs people in through it. GitHub is the only identity provider in v1.

- Authorization code + PKCE (S256 only) for public clients, with exact redirect-URI matching and `iss` in
  the authorization response (RFC 9207).
- ES256 JWT access tokens (`typ: at+jwt`, 10 minutes), published at `/jwks.json`.
- Opaque refresh tokens that rotate on every use, with reuse detection. Browser apps hold them in an
  HttpOnly `__Host-rt_<client>` cookie.
- Metadata at `/.well-known/oauth-authorization-server` (RFC 8414), revocation at `/revoke` (RFC 7009).
- Account endpoints: `GET /v1/me`, `GET /v1/me/export`, `DELETE /v1/me`.

Design: `architecture/docs/system-design.md` §6 and ADRs 0002 and 0009 in the workspace. Implementation
plan: [docs/plans/2026-12-05-auth-v1.md](docs/plans/2026-12-05-auth-v1.md).

| Doc | What it covers |
| --- | --- |
| [docs/client-integration.md](docs/client-integration.md) | How an app signs users in and verifies tokens |
| [docs/sign-in-sequence.md](docs/sign-in-sequence.md) | Sequence diagrams of sign-in, refresh and logout |
| [docs/threat-model.md](docs/threat-model.md) | What we defend against and how |
| [docs/key-rotation.md](docs/key-rotation.md) | Rotating the signing key and the refresh-token key |

## Layout

```text
cmd/auth            the binary: serve | migrate up|down|status | keygen | healthcheck
cmd/authcheck       manual PKCE sign-in check against a running instance
internal/identity   users and their identity-provider accounts (domain, app, adapters: postgres, github)
internal/oauth      authorize, token, revoke, logout, discovery (domain, app, adapters: http, postgres, clients file, JWT)
internal/account    /v1/me, export, deletion and the deletion-hook worker
internal/keys       ES256 keys, JWKS, access- and service-token signing and verification
internal/platform   config, HTTP middleware, database (pool, transactor, migrations), crypto helpers, clock
internal/app        the only composition root: wiring, HTTP server, background workers
migrations          goose SQL migrations, embedded in the binary
config              registered OAuth clients per environment
```

Each module keeps rules in `domain` (no I/O imports), use cases behind interfaces in `app`, and I/O in
`adapters`. Modules never import each other; `internal/app/bridges.go` adapts one module's service to
another's port. `internal/app/architecture_test.go` enforces both rules.

Common changes:

- **New client**: an entry in `config/clients.*.json`. See [docs/client-integration.md](docs/client-integration.md).
- **New identity provider**:
  - Write an adapter that implements `identity/app.ProviderClient`.
  - Add its ID to `config.KnownProviders`. That enables `<ID>_CLIENT_ID` and `<ID>_CLIENT_SECRET`.
  - Add a case in `identityProvidersFromConfig` in `internal/app/wire.go`.
  - Optionally, add an icon and note in `providerLooks` (`oauth/adapters/httpapi/pages.go`).

  The sign-in page, the `/login/{provider}` and `/callback/{provider}` routes, the `identities` table,
  `ADMIN_IDENTITIES` and `/v1/me` already handle any provider.
- **New service to notify on deletion or export**: a `name=url` entry in `DELETION_HOOKS` or `EXPORT_HOOKS`.
  To retire a deletion hook, first let its pending jobs drain. Jobs for a hook that is no longer configured
  keep failing loudly on purpose, so a config mistake can't silently skip a user's deletion. Once you are sure
  the jobs aren't needed, remove them with
  `DELETE FROM deletion_jobs WHERE hook = '<name>' AND done_at IS NULL`.
- **New browser-called endpoint**: register it on the `browser` router in `wire.go`, which gives it CORS
  for the registered client origins.

## Run locally

Needs Docker (Colima works) and Go 1.26.

1. Create a GitHub OAuth app for local use with the callback `http://localhost:8080/callback/github`.
2. Set up local config:

   ```bash
   cp .env.example .env    # fill in the GitHub app, your GitHub user ID and a REFRESH_TOKEN_KEY
   make keygen             # writes secrets/signing-key.pem (gitignored)
   docker compose up --build
   ```

3. Open `http://localhost:8080/.well-known/oauth-authorization-server`. Local clients are in
   `config/clients.development.json`: the site on `localhost:4321` and the dashboard on `localhost:5173`.

`compose.yml` runs PostgreSQL 17 on `127.0.0.1:5433`, applies migrations, and starts the service on
`127.0.0.1:8080` with `COOKIE_SECURE=false`. That setting drops the `__Host-` cookie prefix, because browsers
refuse `__Host-` cookies over plain HTTP. Never use it in production.

## Test

```bash
make test         # everything, including PostgreSQL integration tests via Testcontainers (needs Docker)
make test-short   # unit tests only
make lint         # go vet + golangci-lint (config in .golangci.yml)
make generate     # regenerate sqlc code after changing migrations/ or a queries.sql
```

Integration tests start one PostgreSQL 17 container per package and clone a migrated template database for
each test. `internal/app/e2e_test.go` drives the full browser flow against a fake GitHub.

CI (`.github/workflows/ci.yml`) checks that generated SQL is current, then runs lint, `govulncheck`,
`go test -race ./...` and a Docker build. `deploy.yml` runs the same checks before it deploys `main`.

## Configuration

All configuration comes from environment variables and is validated at startup. A bad value stops the
process with every problem listed.

| Variable | Default | Notes |
| --- | --- | --- |
| `AUTH_ISSUER` | `https://auth.sayedstack.com` | Bare origin. Must use `https` unless `COOKIE_SECURE=false` |
| `AUTH_API_AUDIENCE` | `https://api.sayedstack.com` | `aud` of user access tokens |
| `AUTH_INTERNAL_AUDIENCE` | `https://api.sayedstack.com/internal` | `aud` of service tokens sent to deletion and export hooks |
| `HTTP_ADDR` | `:8080` | |
| `DATABASE_URL` | required | |
| `SIGNING_KEY_FILE` | required | Active ES256 key, PKCS#8 PEM |
| `PREVIOUS_SIGNING_KEY_FILE` | empty | Kept in JWKS for verification during rotation |
| `REFRESH_TOKEN_KEY` | required | Standard base64, at least 32 bytes (`openssl rand -base64 32`) |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | empty | Setting both enables GitHub sign-in. At least one provider must be enabled |
| `ADMIN_IDENTITIES` | empty | `provider:subject,...` accounts that get `role=admin`, e.g. `github:12345` (GitHub's numeric user ID) |
| `SITE_URL` | `https://sayedstack.com` | Where "Back to …" links on Auth's pages point |
| `CLIENTS_FILE` | `/app/config/clients.production.json` | |
| `DELETION_HOOKS` | empty | `name=url,...`, called with a service token when a user deletes their account |
| `EXPORT_HOOKS` | empty | `name=url,...`, where `{sub}` in the URL is replaced with the user ID |
| `COOKIE_SECURE` | `true` | `false` only for plain-HTTP local development |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error` |

## Deploy

Pushing to `main` deploys, via `deploy.yml` and the shared infra workflow, into `/opt/sayedstack/apps/auth`
on the VPS. Traefik routes `auth.sayedstack.com` to it. Before each `up`, `deploy/remote-deploy.sh` runs the
`migrate` service from `compose.production.yml`.

One-time setup:

1. Create the production GitHub OAuth app with the callback `https://auth.sayedstack.com/callback/github`.
2. Create the GitHub repository `elsayed85/sayedstack-auth`, then register and provision the app from
   `infra/`:

   ```bash
   ./stackctl register auth \
     --repository elsayed85/sayedstack-auth \
     --local-path ../auth \
     --domain auth.sayedstack.com \
     --service auth \
     --port 8080
   make provision-app APP=auth
   ```

   `provision-app` creates the database and login and writes `DATABASE_URL` into the server's `.env`.
3. On the server, in `/opt/sayedstack/apps/auth`:
   - Add `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `ADMIN_IDENTITIES` (`github:<your GitHub user ID>`) and
     `REFRESH_TOKEN_KEY` (`openssl rand -base64 32`) to `.env`.
   - Put the signing key at `secrets/signing-key.pem`. Generate it with `auth keygen` or `make keygen`.
   - The container runs as UID 65532, so: `chown -R 65532:65532 secrets && chmod 700 secrets && chmod 600 secrets/*.pem`.
4. Push to `main`. Then check the live service:

   ```bash
   go run ./cmd/authcheck   # defaults: issuer https://auth.sayedstack.com, client web, origin https://sayedstack.com
   ```

   `authcheck` prints an authorize URL. You sign in, paste the URL you land on back into it, and it exchanges
   the code and verifies the access token against `/jwks.json`. Use `-client`, `-redirect` and `-origin` to
   check another client.

### Clients and hooks

| Client | Who | Scopes it may receive |
| --- | --- | --- |
| `web` | sayedstack.com (no sign-in in v1) | `account questions:write votes:write` |
| `dashboard` | the admin console | adds `content:admin` (posts) and `ask:admin` (Ask inbox) |
| `ask` | the Ask site, `ask.sayedstack.com` | `account questions:write votes:write` |

Admin scopes reach a token only on the `dashboard` client and only for admins (`ADMIN_IDENTITIES`).

The Ask service holds member data, so it is Auth's deletion and export hook (ADR 0010). When Ask is deployed,
add to the server's `.env`:

```bash
DELETION_HOOKS=ask=http://ask:8000/internal/v1/user-deletions
EXPORT_HOOKS=ask=http://ask:8000/internal/v1/users/{sub}/export
```

Both containers are on `sayedstack_edge`, where `ask` resolves; Traefik never routes `/internal/*`.

Health: `GET /health` (process up) and `GET /ready` (database reachable). The container healthcheck runs
`/auth healthcheck`, because the distroless image has no shell or curl.

## Rotate keys

See [docs/key-rotation.md](docs/key-rotation.md). Short version: deploy the new signing key as
`SIGNING_KEY_FILE` and keep the old one as `PREVIOUS_SIGNING_KEY_FILE`. After at least 15 minutes (access-token
lifetime plus JWKS cache), remove the previous key.
