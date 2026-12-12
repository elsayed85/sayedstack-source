# ADR 0003: One repository per deployable, plus this architecture repository

Status: accepted (2026-12-05)

## Context
`infra/stackctl` already manages one repository per app (own Compose file, workflow, database, subdomain).
The learning plan suggested a monorepo, but the platform needs independently deployable services.

## Decision
Each service and frontend has its own repository under `~/sayedstack/`. Cross-cutting design (system design,
ADRs, routing table, project briefs) lives in `architecture/`.

## Consequences
- Independent deploys, CI and ownership per service; matches the existing infra.
- Contracts between repos are explicit: OAuth endpoints, OpenAPI documents, the routing table.
- Changes that span services need coordinated releases; keep them additive.
