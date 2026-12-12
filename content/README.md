# sayedstack-content

The Content API behind sayedstack.com: posts (articles, notes, snippets, talks, links), topics, series and
media. The site renders its pages from the public endpoints on each request, so a change is live at once
(ADR 0013). The dashboard writes through the admin endpoints.

- Public: `GET https://api.sayedstack.com/content/v1/...` (no token)
- Admin: `https://api.sayedstack.com/content/v1/admin/...` (an access token from `auth.sayedstack.com` with
  the `content:admin` scope and audience `https://api.sayedstack.com`)
- Health: `https://api.sayedstack.com/ops/content/health`; the contract: `/ops/content/openapi.json`
  and [`openapi.json`](openapi.json) in this repository

Design: [`architecture/projects/02-content.md`](../architecture/projects/02-content.md), ADRs 0011 (rich content
model), 0012 (one API host, one prefix per service) and 0013 (sites render content on request). Build plan: [`docs/plans`](docs/plans).

## Layout

```
src/content/
  platform/      settings, logging, problem+json errors, database, pagination, token verification
  posts/         posts, topics, series: domain → application → adapters (HTTP, Postgres)
  media/         image uploads: sniffing, SVG allowlist, R2 or local storage
  bootstrap/     composition root: container, app, bridges between modules
  migrations/    Alembic, shipped inside the package (`content migrate`)
tests/
  unit/          domain and adapters without Docker
  integration/   PostgreSQL via Testcontainers
  api/           the whole app over HTTP with a real database, a fake clock and test tokens
```

Each module has `domain` (plain Python), `application` (use cases and the ports they need) and `adapters`.
Modules never import each other: `bootstrap/bridges.py` adapts one module's service to another module's port
(posts learn an uploaded image's size from media this way). `make lint` enforces these rules with
import-linter (`[tool.importlinter]` in `pyproject.toml`).

## Run locally

Needs [uv](https://docs.astral.sh/uv/) and Docker.

```bash
make install
make db        # PostgreSQL 17 on 127.0.0.1:5434
make migrate
make run       # http://127.0.0.1:8000, settings from .env.development
```

Uploads land in `var/media` and are served at `http://localhost:8000/_media/...` (development only).
Admin calls need a token from Auth running locally (`make run` in `../auth`, issuer `http://localhost:8080`).

Everything in containers instead: `docker compose --profile app up --build`.

## Test

```bash
make test        # everything; PostgreSQL tests start a container (Docker or Colima)
make test-unit   # no Docker
make check       # lint, import rules, types, tests: what CI runs, minus the dependency audit and image build
make openapi     # after an API change: rewrites openapi.json (a test fails until you do)
```

`tests/api/test_route_security.py` fails when a route is added and not classified. Every admin route is checked
against no token, a member token and a token for another audience.

## Configuration

Environment variables, validated at start; every problem is listed at once.

| Name | Default | Notes |
| --- | --- | --- |
| `ENVIRONMENT` | `production` | `development` and `test` relax the production rules |
| `DATABASE_URL` | (required) | `postgresql://...`; written by `stackctl setup` on the server |
| `HTTP_PORT` | `8000` | |
| `LOG_LEVEL` | `info` | JSON lines on stdout |
| `AUTH_ISSUER` | `https://auth.sayedstack.com` | `AUTH_JWKS_URL` overrides `<issuer>/jwks.json` |
| `API_AUDIENCE` | `https://api.sayedstack.com` | tokens must carry this audience |
| `CORS_ALLOWED_ORIGINS` | dashboard and site | comma-separated |
| `MEDIA_STORAGE` | `r2` | `local` for development; production requires `r2` |
| `MEDIA_PUBLIC_BASE_URL` | `https://media.sayedstack.com` | public URL prefix of stored files |
| `MEDIA_MAX_BYTES` | `5242880` | Traefik allows 6 MiB on the upload route |
| `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | | required when storage is `r2` (secrets) |

## Deploy

Pushing to `main` deploys: `deploy.yml` runs CI, pushes `ghcr.io/elsayed85/sayedstack-content:sha-<commit>`,
copies `compose.production.yml` and `deploy/remote-deploy.sh` to `/opt/sayedstack/apps/content`, runs the
`migrate` service from the new image, starts the new revision and checks the public health URL. A failed
check restores the previous revision. Migrations must work with the previous release too.

One-time setup:

1. DNS in Cloudflare: `A api <VPS_IP>`, DNS only (Traefik gets the certificate).
2. Cloudflare R2: a bucket for media with the custom domain `media.sayedstack.com`, and an R2 API token with
   Object Read & Write on that bucket only.
3. Create the repository and push `main`, then register and set up the app from `infra/`:

   ```bash
   ./stackctl register content \
     --repository elsayed85/sayedstack-content \
     --local-path ../content \
     --domain api.sayedstack.com \
     --service content \
     --compose-project sayedstack-content \
     --port 8000 \
     --health-path /ops/content/health \
     --memory 256M --cpus 0.25 \
     --database
   ./stackctl setup content --no-deploy
   ```

4. Set the secrets (each prompts for its value):

   ```bash
   ./stackctl secret set content R2_ENDPOINT
   ./stackctl secret set content R2_BUCKET
   ./stackctl secret set content R2_ACCESS_KEY_ID
   ./stackctl secret set content R2_SECRET_ACCESS_KEY
   ```

5. `./stackctl deploy content`, then `curl https://api.sayedstack.com/ops/content/health`.

Traefik routes `api.sayedstack.com/content/*` here. A second router on `/content/v1/admin/media` allows 6 MiB
bodies, and a third serves `/ops/content/health` and `/ops/content/openapi.json`. The labels are in
`compose.production.yml` and come from `architecture/docs/routing.md`. Monitoring reads the
`sayedstack.monitoring.url` label.

## Operations

- `GET /health`: the process is up (the container healthcheck runs `content healthcheck`).
  `GET /ready`: the database answers.
- Media files are content-addressed (`<sha256[:2]>/<sha256>.<ext>`) and cached for a year as immutable.
  v1 has no delete endpoint for media.
