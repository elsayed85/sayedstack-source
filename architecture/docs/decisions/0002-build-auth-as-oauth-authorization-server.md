# ADR 0002: Build Auth in Go as a small OAuth 2.1 authorization server

Status: accepted (2026-12-05)

## Context
Every backend, frontend, future MCP server and agent needs identity. Mature options exist (Zitadel, Ory Hydra,
Keycloak). The platform's purpose is to show Sayed's engineering, and the learning plan needs OAuth for MCP.

## Decision
Build Auth in Go. Keep the risk small:
- GitHub is the only identity provider in v1; no passwords are stored.
- Authorization code + PKCE, RFC 8414 metadata, JWKS, RFC 8707 resource indicators, revocation.
- ES256 access tokens (10 min), rotating opaque refresh tokens with reuse detection.
- A published threat model.

## Alternatives
- Zitadel / Ory / Keycloak: safer and feature-rich; less to show; another heavy runtime on a small VPS.
- Hand-rolled JWT login without OAuth: faster, but a dead end for MCP, agents and third-party clients.

## Revisit when
Passwords, MFA, enterprise SSO or compliance certification are needed. Clients depend only on standard OAuth
endpoints, so a certified server can replace Auth without client changes.
