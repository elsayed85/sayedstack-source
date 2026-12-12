# Threat model

Scope: `auth.sayedstack.com` v1. It is an OAuth 2.1 authorization server for public browser clients, with
GitHub as the identity provider, ES256 access tokens and rotating refresh tokens. The service stores no
passwords and no email addresses.

## Assets

| Asset | Where | Impact if lost |
| --- | --- | --- |
| Signing key (ES256) | `secrets/signing-key.pem` on the VPS | Forge an access token for any user, including admin scopes |
| Refresh tokens | Browser cookies; only hashes in the database | Act as that user until the family is revoked or expires |
| Auth session | Browser cookie; hash in the database | Get new codes for any first-party client without signing in again |
| Authorization codes | Callback URLs, briefly | Exchange for tokens within 60 s, given the PKCE verifier |
| `REFRESH_TOKEN_KEY` | `.env` on the VPS | On its own, nothing: it only derives successors of tokens an attacker already holds |
| GitHub OAuth app secret | `.env` on the VPS | Impersonate Auth's GitHub app on GitHub's consent screen |
| User data | PostgreSQL | GitHub ID, login, name, avatar URL, sign-in metadata |

## Trust boundaries

- **Browser ↔ Auth over HTTPS:**
  - Traefik terminates TLS and sets HSTS, `nosniff` and `frame-deny`.
  - Auth itself sets `Referrer-Policy: no-referrer`, `nosniff`, and a strict CSP on its HTML pages.
- **Auth ↔ GitHub:** server-side, PKCE on the GitHub leg too, no GitHub scopes requested. The GitHub token is
  used once and never stored.
- **Auth ↔ PostgreSQL:** the Docker `data` network, with a dedicated database user that owns only the auth
  database.
- **Auth → internal hooks:** the Docker network, authenticated with 60-second service tokens.

## Threats and mitigations

### Stolen access token (XSS in a client, a leaked log, a proxy)
- Lifetime is 10 minutes and tokens are audience-bound. Clients keep them in memory only.
- `role` is informational; services check `scope` and `sub`.
- **Residual:** a stolen token works until it expires. There is no introspection; that is the trade-off of
  self-contained JWTs.

### Stolen refresh token
- Browser clients never see their refresh token: it lives in an HttpOnly `__Host-` cookie, `SameSite=Lax`,
  scoped to `auth.sayedstack.com`.
- Every use rotates it. Presenting a rotated token more than 30 seconds later revokes the whole family
  (RFC 9700 §4.14.2), so whichever of attacker and user refreshes second triggers revocation.
- Each token lasts 30 days, and a family is capped at 90 days whatever happens.
- **Residual:** an attacker who steals a token and refreshes within 30 seconds of the user's own rotation gets
  the same successor. The grace window exists to absorb tab races.

### Authorization code interception
- PKCE S256 is mandatory (`plain` is rejected). Codes are single use, live 60 seconds, and are stored hashed.
- Redeeming a code twice revokes the family the first redemption created.
- The redirect URI must match a registered value byte for byte. RFC 9207 `iss` comes back on every
  authorization response, so clients can detect mix-up.
- Codes never reach logs: the service logs paths without queries, and Traefik's access log drops
  `RequestPath`. This matters because an attacker who starts the flow with their own `code_challenge` could
  redeem a leaked code.

### Open redirect
- Unknown `client_id`, missing or unregistered `redirect_uri`, and repeated parameters all get an error page,
  never a redirect.
- Only errors detected after the redirect URI is validated are sent back to it.

### CSRF on cookie-authenticated endpoints
- `/token`, `/revoke` and `/logout` require `POST` with a form body, plus an `Origin` header from the client's
  allowlist. For `/logout`, any registered client's origin is accepted.
- `SameSite=Lax` keeps cookies off cross-site subrequests.
- CORS allows credentials only from registered origins, and only on those endpoints and `/v1/*`.

### Login CSRF and session fixation
- The GitHub round trip is bound to the browser that started it. A random state goes both to GitHub and into
  `__Host-auth_login_<hash>`. The callback requires both and compares them in constant time.
- The pending request is consumed in one statement (`DELETE … RETURNING`), so a replayed callback URL finds
  nothing.
- The Auth session token is created fresh at each sign-in. It is never taken from the request.

### Logout racing a code redemption
- Logout locks the session row before it revokes the session's families. Code redemption share-locks the same
  row before it creates a family.
- A code redeemed during logout is therefore refused or revoked; it never outlives the logout.
- `internal/oauth/app/token_test.go` covers this with a concurrent test.

### Clickjacking and injected content on the sign-in page
- CSP sets `frame-ancestors 'none'`, `default-src 'none'`, and allows only the service's own stylesheet.
  There is no script.
- Templates use `html/template`, so client names and error text are escaped.

### Signing-key compromise
- The key is a read-only mount, readable only by the container user. It is never logged and never in the
  image.
- [key-rotation.md](key-rotation.md) covers emergency rotation: replace the key with no overlap. Old tokens die
  within 5 minutes, when verifiers' JWKS caches expire.
- **Residual:** anyone with root on the VPS can read the key. Host hardening is in `infra/`.

### Database leak (backup or SQL access)
- Refresh tokens, session tokens, codes and login states are stored only as SHA-256 hashes. They are 256-bit
  random values, so the hashes cannot be reversed.
- Successors need `REFRESH_TOKEN_KEY`, which is not in the database.
- Leaked: GitHub IDs, logins, names, avatar URLs, client IDs and sign-in times. All are public or low
  sensitivity. Backups are encrypted (ADR 0008).

### GitHub account takeover
- Whoever controls a GitHub account controls the matching SayedStack user. Users are matched by GitHub's
  numeric ID, never by login, so a renamed or re-registered login doesn't hand over an account.
- Admin is tied to a configured GitHub ID.
- **Residual:** admin security is only as strong as Sayed's GitHub account, so keep 2FA on it. If it is
  compromised, remove the entry from `ADMIN_IDENTITIES` and restart. Within 10 minutes no token carries
  `content:admin`, because role is re-checked on refresh.

### Deleted account, window of exposure
- `DELETE /v1/me` deletes the user and every session, code and family in one transaction, along with the
  deletion jobs for other services.
- An access token issued earlier still verifies for up to 10 minutes. `/v1/me` rejects it, since the user is
  gone, and other services must treat an unknown `sub` the same way.
- Deletion hooks are retried with backoff until they succeed. From the 5th attempt, failures are logged at
  `error` level.

### Denial of service
- Traefik rate-limits per IP and caps bodies at 1 MiB. Auth caps form bodies at 16 KiB, sets server timeouts,
  and limits the database pool to 8 connections.
- Expired requests, codes and sessions, and dead families, are purged every hour.
- The container has 256 MB of memory and 0.25 CPU, so it can't starve the host.
- **Residual:** a distributed flood of `/authorize` can still fill the `authorization_requests` table for up to
  10 minutes. Revisit if that happens.

### Dependency and supply chain
- Few dependencies: go-jose, x/oauth2, pgx, goose, rs/cors, uuid.
- CI runs `govulncheck` and `golangci-lint` (including gosec) on every change.
- The image is distroless, static, non-root, with a read-only filesystem and no capabilities.

## Out of scope for v1

- Passwords, email, MFA, third-party clients and consent, dynamic client registration and confidential
  clients. Each needs this document revisited.
- Token binding (DPoP). Worth adding when non-browser clients arrive.
