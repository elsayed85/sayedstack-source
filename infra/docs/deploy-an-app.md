# Deploy an application

For a new Python/FastAPI or GenAI backend, generate the deployment foundation:

```bash
make new-app \
  APP=my-agent \
  TARGET=/absolute/path/to/my-agent \
  PORT=8000
```

The generator creates a runnable health endpoint, non-root Docker image,
production Compose file, Traefik subdomain, resource limits, GitHub deployment
workflow, and `DEPLOYMENT.md` checklist. It stops before writing anything when
one of its managed files already exists.

Generated Compose files also register the public health URL through the
`sayedstack.monitoring.url` Docker label. The server monitoring role discovers
that label automatically, probes the HTTPS endpoint every minute, and routes a
persistent failure to the shared Telegram alert channel. No per-project
Grafana setup is required.

For an existing non-Python application, copy `templates/app/compose.yml` to
`compose.production.yml`, copy `templates/app/deploy.yml` to
`.github/workflows/deploy.yml`, and replace every `REPLACE_*` placeholder.

## Runtime configuration

Every deployed application directory has two separate environment files:

- `.env` contains application configuration and secrets. The deployment
  workflow creates an empty mode-`600` file only when it does not already
  exist, never overwrites an existing file, and enforces mode `600`.
- `.image.env` contains only the immutable image tag selected by the deployment
  workflow. It is replaced atomically on every deployment and passed to Docker
  Compose with `--env-file`.

This separation prevents a deployment from erasing database passwords, API
keys, or other runtime configuration while still deploying the exact image
built from the Git commit.

## Shared gateway middlewares

Traefik loads three shared middlewares from its file provider. The platform
role manages them in
[`ansible/roles/platform/files/traefik/dynamic/middlewares.yml`](../ansible/roles/platform/files/traefik/dynamic/middlewares.yml);
Traefik reloads the file when it changes. Reference them from app labels with
the `@file` suffix:

| Middleware | What it does |
| --- | --- |
| `security-headers@file` | HSTS (one year, subdomains), `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`; strips `Server` and `X-Powered-By`. |
| `api-ratelimit@file` | 10 requests per second per client IP on average, bursts up to 50; excess gets `429`. Over IPv4 only: before the domain gets an AAAA record, enable IPv6 in Docker, or every IPv6 client shares one limit. |
| `api-body-limit@file` | Rejects request bodies over 1 MiB with `413`. It buffers whole requests and responses, so keep it off streaming routes (server-sent events); a route that accepts uploads defines its own limit on its own router. |

List `security-headers@file` first so rejected requests carry the headers too.
CORS is not a gateway concern: each service sets its own allowed origins.

### Example: an API service on `api.sayedstack.com`

Services share the API host and own path prefixes listed in the platform
routing table (`architecture/docs/routing.md`). Each service also exposes its
`/health` and `/openapi.json` under `/ops/<service>/`, rewritten by Traefik.
This is the label set for Content; replace `content` and the prefix for another
service:

```yaml
labels:
  - traefik.enable=true
  # Public API: api.sayedstack.com/v1/* -> the service, unchanged.
  - traefik.http.routers.content.rule=Host(`api.sayedstack.com`) && PathPrefix(`/v1`)
  - traefik.http.routers.content.entrypoints=websecure
  - traefik.http.routers.content.tls.certresolver=cloudflare
  - traefik.http.routers.content.service=content
  - traefik.http.routers.content.middlewares=security-headers@file,api-ratelimit@file,api-body-limit@file
  # Operational paths: /ops/content/health -> /health, /ops/content/openapi.json -> /openapi.json.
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

Write `$${1}`, not `$1`: Compose would otherwise treat `$1` as a variable and
replace it with an empty string. Nothing routes `/internal/*`; internal
endpoints are reachable only on the Docker network.

`tests/integration/test_gateway.py` runs Traefik with the real middlewares and
this label set (without the TLS lines) and checks the headers, the rewrite, the
body limit, the rate limit and that `/internal/*` is not routed. Run it with
`make test-integration`.

## Database migrations

The deployment script can run migrations from the new image before the new
containers start. Opt in by adding a `migrate` service under the `migrate`
profile to `compose.production.yml`, using the same image and the command that
applies your migrations:

```yaml
services:
  migrate:
    image: ghcr.io/elsayed85/sayedstack-content:${IMAGE_TAG:?}
    profiles: [migrate]
    command: ["alembic", "upgrade", "head"]
    env_file:
      - .env
    networks:
      - data
```

The profile keeps `up` from starting it. On every deployment
`remote-deploy.sh` pulls the new image, runs `docker compose run --rm migrate`,
and only then starts the new revision. If the migration fails, the deployment
stops, the previous Compose file and image tag are restored, and the running
containers are left as they were.

Migrations must follow expand/contract: each one must work with the previous
release too, because an automatic rollback restores the old image without
undoing the schema. Ship destructive changes in a later release than the code
that stops using them.

A migration that waits for a table lock makes every later query on that table
wait behind it, which takes the live service down while it waits. Start each
migration with short limits so it fails, and the deployment rolls back,
instead:

```sql
SET lock_timeout = '5s';
SET statement_timeout = '60s';
```

Build indexes on large tables with `CREATE INDEX CONCURRENTLY` (outside a
transaction).

New service repositories copy `templates/app/remote-deploy.sh` to
`deploy/remote-deploy.sh`.

## Provision a project database

From the infrastructure repository, run:

```bash
make provision-app APP=my-agent
```

The first run generates a stable, ignored credential file at
`secrets/apps/my-agent.env`, creates a dedicated PostgreSQL login and database,
and adds a marked `DATABASE_URL` block to
`/opt/sayedstack/apps/my-agent/.env`. Later runs reuse the password and update
only that marked block, leaving API keys and other application settings intact.

Application names determine database ownership: `my-agent` receives database
`app_my_agent` and role `app_my_agent_user`. Each application role has a
connection limit of ten on this shared portfolio PostgreSQL instance.

## Rules

1. Never publish application, PostgreSQL, or Redis ports on the host.
2. Only Traefik publishes ports 80 and 443.
3. Attach web containers to `sayedstack_edge`.
4. Attach containers needing PostgreSQL or Redis to `sayedstack_data`.
5. Give every project its own PostgreSQL database and user.
6. Store runtime secrets in the server-side `.env` file. Never add image state
   such as `IMAGE_TAG` to that file; the workflow owns `.image.env`.
7. Build images in GitHub Actions and pull them on the VPS; do not spend the
   small server's CPU/RAM compiling every project.
8. Keep `sayedstack.monitoring.url` on the public, dependency-light health
   endpoint. Never place credentials or secret query parameters in this URL.
9. Add the app's DNS record in Cloudflare before its first deploy:
   `A <app> <SERVER_IP>`, DNS only. There is no wildcard record
   ([ADR 0002](decisions/0002-explicit-dns-and-wildcard-default-cert.md));
   `./stackctl doctor <app>` names the record when it is missing.

Typical internal connection names are `postgres:5432` and `redis:6379` because
Docker DNS resolves service names on the shared data network.

For higher-risk projects, use a dedicated Redis container instead of the shared
instance. Redis database numbers and key prefixes are convenience boundaries,
not strong security isolation.

