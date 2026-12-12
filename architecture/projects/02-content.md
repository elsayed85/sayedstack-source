# Project 2: Content service (Python)

Time box: 1.5 weeks · Repo: `~/sayedstack/content` (new; GitHub `elsayed85/sayedstack-content`) · Host: `api.sayedstack.com/content/*` (ADR 0012)

## Why

The source of truth for everything Sayed publishes: articles, notes, snippets, talks and links, organised by
topics, tags and series. The dashboard writes to it and the site renders from it on each request. It is the first service behind
the API gateway, so it sets the pattern every later API service (Ask first) follows.

Revised 2026-12-06: questions moved to the Ask service (ADR 0010); the post model got richer (ADR 0011); the
site renders on request, so there is no rebuild trigger (ADR 0013).

## Read first

- `architecture/docs/system-design.md`: §6.2–§6.4 (verifying tokens), §7.1, §7.3, §8.2 (the core of this
  project), §10–§14
- `architecture/docs/decisions/0001`, `0006`, `0007`, `0010`, `0011`, `0012`, `0013`
- `architecture/docs/routing.md` (from Project 0)
- `profile/src/content.config.ts` (the post schema the site expects), one post in `profile/src/content/blog/`,
  and `profile/docs/WRITING.md` (the MDX components posts may use)
- `infra/docs/deploy-an-app.md`, `infra/docs/stackctl.md`, design §16 "Naming" (create the repo yourself, then
  `stackctl register content --domain api.sayedstack.com ...` and `make provision-app APP=content`; do **not**
  use `stackctl create` or the infra Python template)
- Auth's README and `docs/client-integration.md` ("Verify tokens") (Project 1)

## Prerequisites

- Project 1 deployed (JWKS reachable), Project 0 done (backups, middlewares, R2 media bucket + token).

## Build

1. **Skeleton**: ports-and-adapters per module (`posts`, `media`), each with `domain`,
   `application`, `adapters`; app factory as the composition root; settings validated at startup; JSON logs
   with `request_id`; `/health`, `/ready`; RFC 9457 errors; cursor pagination; Dockerfile (non-root); Compose
   with Traefik labels using the shared middlewares; separate migration step; CI; import rules checked in CI.
2. **Token verification**: JWKS fetched and cached by `kid`; validate `typ`, `iss`, `aud`, `exp`, signature;
   scope dependency per route; `sub` as the owner key. A test helper mints tokens with a local key.
3. **Posts** (ADR 0011): kinds `article`, `note`, `snippet`, `talk`, `link`; fields matching the site schema
   (slug, lang, translation_key, title, description, body_mdx, tags, cover media + alt + credit, social image
   (PNG/JPEG only), status, published_at, updated_at) plus kind-specific fields, topics (1–3), series and
   position, reading time, author (`author_sub` + snapshot), and an **SEO section** (SEO title and description
   overrides, social image + alt, canonical URL, noindex) with a computed SEO checklist: blocking problems stop
   publishing, the rest are warnings shown in the dashboard. MDX bodies limited to allowlisted components and
   no `import`/`export`. Public read endpoints (published only, filters, related posts, series navigation);
   admin CRUD, publish, unpublish. Slug unique per language.
4. **Topics and series**: admin CRUD; public lists; a topic or series in use cannot be deleted.
5. **Media**: admin upload (PNG, JPEG, WebP, SVG sanitised or rejected; size limit; content-type sniffing),
   stored in R2 through a storage port (a local-filesystem adapter for development and tests), public URL on
   `media.sayedstack.com`; admin list.
6. **OpenAPI and health on the shared host**: served at `api.sayedstack.com/ops/content/openapi.json` and
   `/ops/content/health` (Traefik rewrite, routing.md); the monitoring label points at the health URL. OpenAPI
   checked into the repo so frontends can generate clients; CI fails if it is stale.
7. **Docs**: README, `docs/threat-model.md`, update `architecture/docs/routing.md`.

## Stack (builder may swap equivalents)

Current stable Python, `uv`, FastAPI, Pydantic v2 + pydantic-settings, SQLAlchemy 2 (async) + asyncpg, Alembic,
PyJWT with cryptography, an S3 client for R2, pytest + Testcontainers PostgreSQL, ruff, a strict type checker.

## Not doing

Questions, votes and member data (Ask, ADR 0010), deletion/export hooks (no member data), multiple authors
(designed for, not enabled), scheduled publishing, revisions/history, comments, bookmarks, search (the site has
Pagefind), events/outbox, email, AI features, image resizing pipeline.

## Done when

- Deployed at `api.sayedstack.com` behind the shared middlewares; health monitored; CI green.
- With a real token from Auth: an admin creates a topic and a series, creates and publishes a post in them,
  and the public API returns it at once with related posts and series navigation.
- Tests cover: scope enforcement on every admin route, publish/unpublish transitions (including illegal ones),
  per-kind validation, the SEO checklist (blocking vs warning), the MDX guard rails, slug uniqueness per
  language, media sniffing and SVG rejection.

## Could cut if over time

Related posts (the site can compute them), social image field, media list (upload only).

## Open items for this conversation

Exact schemas and indexes, how the background task runs (in-process task vs a second container from the same
image), the MDX component allowlist mechanism, upload size and rate numbers.
