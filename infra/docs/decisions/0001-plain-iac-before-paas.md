# ADR 0001: Plain infrastructure as code before a PaaS panel

## Status

Accepted.

## Decision

Use Ansible, Docker Compose, Traefik, PostgreSQL, and Redis as the initial
platform. Keep Coolify and Dokploy optional.

## Reason

The server should be reproducible from Git even if a panel database is lost.
This approach also exposes the networking, TLS, persistence, security, and
deployment concepts that a senior backend/GenAI engineer is expected to
understand. A panel can later consume the same application repositories without
becoming the source of truth for the host.

