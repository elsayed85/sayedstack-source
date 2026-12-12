# ADR 0002: Explicit DNS records and a wildcard default certificate

## Status

Accepted (2026-12-06). Replaces the `A * <SERVER_IP>` record from the original
setup steps.

## Context

DNS had a wildcard record, so every name under `sayedstack.com` resolved to the
VPS. Traefik only held certificates for hostnames that some router claimed, each
issued on demand. A stray name such as `test.sayedstack.com` therefore reached
Traefik with no certificate to match, got Traefik's self-signed default, and
browsers showed a security warning. The README said TLS was a wildcard, but no
wildcard certificate was configured.

Per-host issuance had two more costs. Every new hostname appeared in public
Certificate Transparency logs, and scanners probed `auth.sayedstack.com` for
`.env` files within minutes of its certificate. And a new app's first deploy
depended on that issuance succeeding, which failed once on DNS propagation.

## Decision

- **No wildcard DNS record.** Each public hostname gets its own Cloudflare record
  (`A <name> <SERVER_IP>`, DNS only). Unknown names do not resolve.
- **Traefik's default certificate is a Let's Encrypt wildcard** for
  `sayedstack.com` and `*.sayedstack.com`, issued through the existing Cloudflare
  DNS challenge (`traefik/dynamic/tls.yml`). Anything that still reaches the
  server without a matching router, such as a request by IP or a record left
  behind after an app is removed, gets a valid certificate and Traefik's plain
  404.
- `stackctl doctor` prints the record to add when an app's DNS check fails.

## Consequences

- Creating an app now has one manual step: add its DNS record in Cloudflare.
  Automating it would need a Cloudflare token with DNS edit rights in `stackctl`,
  which is not worth it at the current pace of new apps.
- Apps on a single-label subdomain are covered by the wildcard, so their
  hostnames no longer have to appear in Certificate Transparency logs.
  Certificates already issued per host stay in the logs.
- Names two labels deep (`a.b.sayedstack.com`) are not covered by the wildcard
  and still get their own certificate.
