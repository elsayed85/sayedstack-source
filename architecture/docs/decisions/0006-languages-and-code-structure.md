# ADR 0006: Go for Auth, Python for Content, ports and adapters everywhere

Status: accepted (2026-12-05)

## Decision
- Auth in Go: small memory footprint, strong standard library for HTTP and crypto, fits the security-critical role.
- Content (and later AI services) in Python with FastAPI: matches the GenAI learning plan and its ecosystem.
- Frontends in TypeScript (Astro site, React dashboard).
- Every service uses ports and adapters: domain and use cases have no framework or database imports;
  adapters implement interfaces; wiring happens in one composition root.

## Consequences
- Two backend languages show that services are independent through contracts, not shared code.
- No shared code libraries between services in v1; conventions are documented instead.
