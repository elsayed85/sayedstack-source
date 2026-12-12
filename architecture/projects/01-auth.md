# Project 1: Auth service (Go)

Time box: 1 week · Repo: `~/sayedstack/auth` (new; GitHub `elsayed85/sayedstack-auth`) · Host: `auth.sayedstack.com`

## Why

Every app on the platform signs users in through this service, and later MCP servers, agents and other websites
will too. It must be small, standard and safe: an OAuth 2.1 authorization server with GitHub as the only identity
provider.

## Read first

- `architecture/docs/system-design.md`: §6 (identity and access, the core of this project), §7, §8.1, §11–§13
- `architecture/docs/decisions/0002-build-auth-as-oauth-authorization-server.md`, `0006-languages-and-code-structure.md`
- `infra/docs/deploy-an-app.md`, `infra/docs/stackctl.md`, design §16 "Naming" (create the repo yourself, then
  `stackctl register auth ...` and `make provision-app APP=auth`; never `stackctl create`)
- `architecture/docs/routing.md` (from Project 0)
- Specs as needed: OAuth 2.1 draft, RFC 7636 (PKCE), RFC 8414 (metadata), RFC 8707 (resource indicators),
  RFC 7009 (revocation), RFC 7517 (JWK), MCP authorization 2025-11-25 (for what must stay possible later)

## Prerequisites from Sayed

- A GitHub OAuth App (callback `https://auth.sayedstack.com/callback/github`, plus a local-dev one).
- Sayed's GitHub user ID for the admin list.

## Build

1. **Skeleton**: ports-and-adapters layout (`cmd/auth`, `internal/<module>/{domain,app,adapters}`), env config
   validated at startup, JSON logs with `request_id`, `/health`, `/ready`, graceful shutdown, Dockerfile
   (non-root, distroless or similar), Compose with Traefik labels, CI.
2. **Data**: migrations for users, GitHub identities, auth sessions, refresh-token families/tokens (hashed),
   deletion-hook jobs. Registered clients come from a versioned config file in v1 (`dashboard`, `web`).
3. **Keys and discovery**: ES256 key loading (from a mounted secret), `kid`, `/jwks.json` (active + previous),
   `/.well-known/oauth-authorization-server`. Key rotation documented.
4. **Sign-in**: `/authorize` (PKCE S256 required, exact redirect URI match, `state`, `resource`, `scope`) →
   GitHub OAuth → `/callback/github` → upsert user → Auth session cookie → redirect with code. Minimal sign-in
   and error pages styled like the site.
5. **Tokens**: `/token` for `authorization_code` and `refresh_token` grants; access token claims per §6.3;
   refresh token in an HttpOnly cookie named per client (`rt_<client>`), rotation, reuse detection with the
   30-second grace window; `/revoke`; `/logout`.
6. **Roles, scopes, audiences**: admin from configured GitHub IDs; scopes = role scopes ∩ client's allowed
   scopes (§6.2; `web` never gets `content:admin`); first-party tokens carry both the API and Auth audiences
   (§6.3).
7. **Account API** (bearer token with Auth audience + `account` scope): `GET /v1/me`, `GET /v1/me/export` (calls registered export hooks), `DELETE /v1/me`
   (revokes everything, deletes the user, enqueues deletion hooks; a worker delivers them with retries, using
   service tokens per §6.4). Hooks are configured (v1: Content's internal URLs); if Content is not deployed yet,
   jobs wait and retry.
8. **CORS**: allowlist of the registered clients' origins, credentials allowed.
9. **Docs**: README (run, test, deploy, rotate keys), `docs/threat-model.md`, a sequence diagram of sign-in.

## Stack (builder may swap equivalents)

Current stable Go, standard `net/http` routing, `pgx` + `sqlc`, `goose` or `golang-migrate`, `go-jose` (JOSE/JWK),
`golang.org/x/oauth2` for GitHub, tests with `testing` + Testcontainers PostgreSQL.

## Not doing

Passwords, email, Google, MFA, consent screen, Client ID Metadata Documents, dynamic client registration,
client-credentials grant for external clients, admin UI for users, OIDC ID tokens/userinfo (add later if a
client needs them).

## Done when

- A test client completes the full PKCE flow against the deployed service and receives a token whose
  signature verifies against `/jwks.json`.
- Tests cover: PKCE failure, wrong redirect URI, expired code, code reuse, refresh rotation, concurrent refresh
  inside the grace window (same successor), reuse after the window (family revoked), revocation, role ∩ client
  scope assignment, audiences, account deletion enqueues hooks.
- Deployed at `auth.sayedstack.com` via `stackctl`, health monitored, CI green, threat model written.

## Could cut if over time

Export endpoint (keep deletion; export can be manual for now), styled pages (plain HTML), previous-key slot in JWKS.

## Open items for this conversation

Exact token/session lifetimes within the stated bounds, session storage details, how the deletion worker is
scheduled (in-process ticker is fine), local development setup for the GitHub callback.
