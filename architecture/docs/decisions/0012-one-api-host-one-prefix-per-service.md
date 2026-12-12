# ADR 0012: One API host, one path prefix per service

Status: accepted (2026-12-06) · Refines ADR 0001 and the routing table

## Context
The platform will have many API services (Content, Ask, later MCP and AI services). The routing table gave the
first service, Content, everything under `/v1/*` and later services narrower prefixes (`/v1/ask/*`). That makes
the first service special, lets two services collide on a resource name (Content and Ask both have topics), and
ties every service to one global version number. The alternative raised was one subdomain per API service.

## Decision
- **All APIs share `api.sayedstack.com`.** Each service owns exactly one prefix, named after its domain:
  `/content/*`, `/ask/*`, and so on. There is no catch-all.
- **Each service versions on its own** below its prefix: `/content/v1/posts`, `/ask/v1/questions`. A breaking
  change in one service is `/content/v2/...` and touches nobody else.
- **Services serve their full public path** (no prefix stripping), so OpenAPI paths equal public URLs.
- **Operational paths are unchanged**: `/ops/{service}/health` and `/ops/{service}/openapi.json`.
- **Subdomains are for different kinds of endpoint only**: frontends (`dashboard.`, `ask.`), the OAuth issuer
  (`auth.`: its URL is in every token and it needs its own cookies) and static media (`media.`, R2).

## Alternatives
- **A subdomain per API service** (`content.`, `ask.`): clear ownership too, but every service adds a DNS record,
  a certificate name and a CORS origin per frontend, gateway policies are repeated per host, and moving an
  endpoint between services changes its host. Clients would see the internal service layout.
- **Resource prefixes without a service namespace** (`/v1/posts`, `/v1/questions`): prettier URLs, but names
  collide across services and the routing table grows with every resource.

## Consequences
- Frontends need one API base URL and one access-token audience (`https://api.sayedstack.com`).
- Content's routes are `/content/v1/...`; Ask's are `/ask/v1/...`. Nothing is deployed yet, so no client breaks.
- infra's example label set (`infra/docs/deploy-an-app.md`, tested by `tests/integration/test_gateway.py`) still
  shows `PathPrefix(/v1)`; update it to `/content` when infra is next changed.
