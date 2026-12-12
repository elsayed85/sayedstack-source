# ADR 0009: Auth v1 token, cookie and identity details

Status: accepted (2026-12-05)

## Context
§6 of the system design fixes Auth's contract: OAuth 2.1 with PKCE, ES256 access tokens, rotating refresh
tokens with a 30-second grace window, per-client refresh cookies, and an Auth session. Building it raised
details the design leaves open, plus a few the review before the first deploy settled. They refine §6 and do
not change any client-visible endpoint.

## Decision

**Lifetimes**
- Authorization code: 60 s, single use, stored as a SHA-256 hash. Reusing a code revokes the refresh-token
  family it produced.
- Pending authorization request (during the identity-provider round trip): 10 min.
- Refresh token: each token is valid for 30 days from issue (sliding), and a family has a hard cap of 90 days.
- Auth session: 30 days, absolute.

**Refresh rotation without storing plaintext**
- Only SHA-256 hashes of refresh tokens are stored.
- A rotated token's successor is `HMAC-SHA256(REFRESH_TOKEN_KEY, "rt/v1/successor\0" ‖ parent)`. A request
  inside the grace window can therefore get the same successor without the server keeping any token.
- A replay inside the grace window follows the chain to the newest token that hasn't been rotated. Several
  tabs racing each other then end up holding the live token, not a spent one that would later trigger reuse
  detection.

**Cookies**
- With `COOKIE_SECURE=true` (production), cookie names carry the `__Host-` prefix: `__Host-rt_<client>`,
  `__Host-auth_session`, and `__Host-auth_login_<hash of state>`. The prefix makes browsers enforce
  `Secure`, `Path=/` and no `Domain`, which pins every cookie to `auth.sayedstack.com`.
- Local development over plain HTTP drops the prefix.
- Each sign-in gets its own binding cookie, so two tabs signing in at once don't interfere.

**CSRF and logout**
- `/token`, `/revoke` and `/logout` require an `Origin` header from the client's allowlist (for logout, from
  any registered client's allowlist), on top of `SameSite=Lax`.
- Logout locks the session row before it revokes the session's families. Code redemption share-locks the same
  row before it creates a family. So a code redeemed during logout is either revoked or refused; it can never
  survive the logout.

**Roles**
- Role is derived at token issue from configured admin identities (`ADMIN_IDENTITIES`, for example
  `github:12345`) and is not stored. It is re-applied on every refresh, so a demotion takes effect within
  one access-token lifetime.

**Identities are provider-neutral**
- Users link to rows in one `identities` table, keyed by `(provider, subject)`, where `subject` is the
  provider's stable user ID (GitHub's numeric ID as text). A user has at most one identity per provider.
- The sign-in page lists the configured providers, and the routes are `/login/{provider}` and
  `/callback/{provider}`.
- `/v1/me` returns `login`, `name` and `picture` from the most recently used identity (the same values as the
  access-token claims), plus an `identities` array.
- GitHub is still the only provider in v1. Adding one is a new adapter, its ID in config and one wiring case.
  Each provider is enabled by its own credentials. No schema or contract changes.
- **Deletion is explicit:** account deletion revokes the user's sessions, families and codes through the
  oauth module's own use case before it deletes the user. The database's foreign-key cascades are only a
  backstop, so the modules could later be split into separate databases or services.

**Logging**
- The service logs paths without query strings.
- The Traefik access log is JSON without `RequestPath`, because that field includes the query string, and
  OAuth callbacks carry codes there.

## Alternatives
- Storing the successor token encrypted so it can be returned within the grace window: needs a key anyway and
  keeps recoverable tokens in the database. HMAC derivation keeps nothing recoverable.
- A `github_identities` table: simpler for v1, but a second provider would mean a new table, new joins and a
  breaking `/v1/me` change.
- One `auth_login` cookie: breaks concurrent sign-ins in two tabs.

## Consequences
- Rotating `REFRESH_TOKEN_KEY` invalidates no tokens. At most, a replay inside the grace window across the
  restart gets `invalid_grant`.
- The `/v1/me` contract is set before any client uses it.
