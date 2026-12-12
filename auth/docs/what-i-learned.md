# What I learned building Auth

Notes from building and deploying `auth.sayedstack.com` (v1), to turn into a post. Each point is something
that happened in this build, not general advice.

## The protocol is the easy part; the edges are not

OAuth 2.1 with PKCE is well specified. The work was in the details the specs leave to you: how long each thing
lives, what happens when two tabs refresh at once, and what a log line can leak.

## A race between logout and sign-in

A user signs out while an authorization code from the same session is being redeemed. Without care, the
redemption creates a new refresh-token family after logout has revoked the old ones, so the user stays signed
in after signing out.

The fix is a lock order. Logout locks the session row (`FOR UPDATE`) before revoking its families. Code
redemption share-locks the same row (`FOR SHARE`) before it locks the code and creates a family, and refuses if
the session is gone. A concurrent test covers it, and it fails when the locks are removed. That check, deleting
the fix and watching the test go red, is the only reason I trust the test.

## Rotating refresh tokens without storing them

Refresh tokens rotate on every use, and only their hashes are stored. That clashes with the grace window:
when two tabs refresh with the same token a moment apart, both should get the same new token, but the server
no longer has it.

The answer was to derive it. A token's successor is an HMAC of the parent under a server key, so a replay
inside the window recomputes the same successor without anything recoverable in the database. A replay also
follows the chain to the newest live token, so racing tabs end up holding the live one, not a spent token
that would later trigger reuse detection and sign everyone out.

## Decide the shape of things before the first deploy

I started with a `github_identities` table. Before the first deploy I replaced it with a provider-neutral
`identities` table keyed by `(provider, subject)`. That was an in-place migration edit then. After launch it
would have been a new table, new joins and a breaking change to `/v1/me`. The same goes for account deletion:
it now revokes sessions and tokens through the oauth module's own use case, and the database cascades are
only a backstop, so the modules can be split later.

An architecture test enforces the module boundaries (no cross-module imports, no I/O in domain packages), so
the structure doesn't erode one convenient import at a time.

## Logs are an attack surface

OAuth codes travel in query strings. The service logged paths without queries from the start, but Traefik's
access log has a `RequestPath` field that holds the full URI, query included. A leaked code plus an attacker's
own PKCE verifier is a working attack, so that field is now dropped. After the first real sign-in I grepped
both logs for `code=` and found nothing.

## Scanning before deploying

`govulncheck` found vulnerabilities in the Go standard library and in `golang.org/x/crypto`. Bumping Go and
x/crypto before the first deploy cost minutes. Finding out after would have meant a patch release on a live
auth server.

## The first deploy failed, and not because of the code

It failed twice before it passed:

1. The server's image pull was reset mid-download. That was a transient network fault, and re-running fixed it.
2. The container was healthy inside the server, but the deploy's outside health check got a self-signed
   certificate. Let's Encrypt had checked the DNS challenge before Cloudflare's nameservers served the TXT
   record, so no certificate was issued and Traefik served its default one.

The lesson: "the app is healthy" and "the app is reachable over valid TLS" are different checks, and a
first deploy depends on certificate issuance succeeding.

## Wildcard DNS without a wildcard certificate

DNS had a wildcard record, so every subdomain reached the server, but certificates were issued per hostname.
Any unknown subdomain got Traefik's self-signed certificate and a browser warning. Per-host certificates also
land in public Certificate Transparency logs. Within minutes of `auth.sayedstack.com` getting its certificate,
the logs filled with scanners asking for `/.env`, `/.git/HEAD` and similar.

Now each app has an explicit DNS record, unknown names don't resolve, and Traefik's default certificate is a
real wildcard, so anything that still arrives gets a valid certificate and a plain 404.
