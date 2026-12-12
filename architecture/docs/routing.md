# Routing table

Which service owns which public address. Traefik (ADR 0001) routes by host, and on `api.sayedstack.com` by path
prefix. A new service claims a new prefix here, in the same change as its ADR, without changing existing URLs.

## Hosts

| Host | Serves | Owner repo |
|---|---|---|
| `sayedstack.com` | Public site (Astro, renders on request, ADR 0013) | `profile` |
| `dashboard.sayedstack.com` | Admin dashboard (static SPA) | `dashboard` |
| `auth.sayedstack.com` | Authorization server, sign-in pages, `/v1/me*` account endpoints | `auth` |
| `ask.sayedstack.com` | Ask site (renders on request, ADR 0010, 0013) | `ask-web` |
| `api.sayedstack.com` | Public API, routed by path prefix (below) | one service per prefix |
| `media.sayedstack.com` | Public media files (Cloudflare R2 bucket, not Traefik) | `content` writes, R2 serves |

## `api.sayedstack.com` path prefixes

| Prefix | Service | Notes |
|---|---|---|
| `/content/*` | `content` | Posts, topics, series, admin endpoints (design §8.2), versioned as `/content/v1/...` |
| `/content/v1/admin/media` | `content` | Media uploads; own router with a larger body limit (below) |
| `/ask/*` | `ask` | Threads (questions, conversations, work), likes, members, admin inbox (design §8.3, ADR 0019), versioned as `/ask/v1/...` |
| `/ops/content/health` | `content` | Rewritten to `/health` |
| `/ops/content/openapi.json` | `content` | Rewritten to `/openapi.json` |
| `/ops/ask/health`, `/ops/ask/openapi.json` | `ask` | Rewritten the same way |
| `/internal/*` | none | Never routed by Traefik; internal routes are reachable on the Docker network only |

Each service owns exactly one prefix named after its domain and versions below it (ADR 0012). There is no
catch-all: a path no service claims gets Traefik's 404. Services serve their full public path, so their
OpenAPI paths equal the public URLs.

## Operational paths

Every API service exposes its liveness check and OpenAPI document on the shared host, namespaced by service:

- `api.sayedstack.com/ops/{service}/health` → the service's `/health` (used by monitoring and the deploy check)
- `api.sayedstack.com/ops/{service}/openapi.json` → the service's `/openapi.json`

Only those two paths are routed; anything else under `/ops/{service}/` returns 404.

## Example label set

The ops router restricts the paths and rewrites them with `replacePathRegex`; the shared middlewares come from
infra's file provider (`name@file`). This is the label set for Content; the tested copy and the middleware
reference live in `infra/docs/deploy-an-app.md` (checked by `infra/tests/integration/test_gateway.py`).

```yaml
labels:
  - traefik.enable=true
  - traefik.http.routers.content.rule=Host(`api.sayedstack.com`) && PathPrefix(`/content/`)
  - traefik.http.routers.content.entrypoints=websecure
  - traefik.http.routers.content.tls.certresolver=cloudflare
  - traefik.http.routers.content.service=content
  - traefik.http.routers.content.middlewares=security-headers@file,api-ratelimit@file,api-body-limit@file
  - traefik.http.routers.content-ops.rule=Host(`api.sayedstack.com`) && PathRegexp(`^/ops/content/(health|openapi\.json)$`)
  - traefik.http.routers.content-ops.entrypoints=websecure
  - traefik.http.routers.content-ops.tls.certresolver=cloudflare
  - traefik.http.routers.content-ops.service=content
  - traefik.http.routers.content-ops.middlewares=security-headers@file,api-ratelimit@file,content-ops-path
  - traefik.http.middlewares.content-ops-path.replacepathregex.regex=^/ops/content/(.*)
  - traefik.http.middlewares.content-ops-path.replacepathregex.replacement=/$${1}
  - traefik.http.services.content.loadbalancer.server.port=8000
  - sayedstack.monitoring.url=https://api.sayedstack.com/ops/content/health
```

`$${1}` is Compose's escape for a literal `$1`.

### Upload router (Content media)

`api-body-limit@file` rejects bodies over 1 MiB, which is too small for images. Content adds a third router for
uploads only, with its own buffering limit just above the service's own upload limit (5 MiB):

```yaml
  - traefik.http.routers.content-media.rule=Host(`api.sayedstack.com`) && PathPrefix(`/content/v1/admin/media`)
  - traefik.http.routers.content-media.entrypoints=websecure
  - traefik.http.routers.content-media.tls.certresolver=cloudflare
  - traefik.http.routers.content-media.service=content
  - traefik.http.routers.content-media.middlewares=security-headers@file,api-ratelimit@file,content-upload-limit
  - traefik.http.middlewares.content-upload-limit.buffering.maxRequestBodyBytes=6291456
```
