# ADR 0001: Traefik is the API gateway

Status: accepted (2026-12-05)

## Context
v1 needs one public API address, rate limits and TLS. Traefik already runs on the VPS and routes every subdomain.

## Decision
Use Traefik as the gateway: host and path-prefix routing, TLS, per-IP rate limits, body size limits and security
headers through shared middlewares defined in `infra/`. Each service verifies JWTs itself using Auth's JWKS.
No custom gateway service.

## Consequences
- No new service to run, no extra network hop, no single component that must understand every token.
- Every service must implement token verification (shared conventions in `system-design.md` §11).
- Public URLs (`api.sayedstack.com/v1/...`) do not change if a dedicated gateway is added later.

## Revisit when
Several services need the same cross-cutting logic that Traefik cannot express (request aggregation, a
backend-for-frontend, centralised token exchange).
