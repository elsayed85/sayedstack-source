# Production deployment

The site runs as a Node server (`server/server.mjs`) in a read-only, non-root container. It serves the
prerendered pages and the `/_astro/` assets, and renders blog pages on each request from the Content API
(architecture ADR 0013–0015). Traefik on the SayedStack VPS owns ports 80/443, TLS, compression and routing.
The container publishes no host port and receives traffic only through the shared `sayedstack_edge` Docker
network.

## Domain behavior

- `https://sayedstack.com` is canonical.
- `https://www.sayedstack.com` permanently redirects to the canonical domain.
- Certificates are issued through Traefik's Cloudflare DNS challenge.

## Runtime

| Setting           | Value                                                                    |
| ----------------- | ------------------------------------------------------------------------ |
| Port              | `4321` (`PORT`, `HOST`)                                                  |
| Health            | `GET /health` answers `{"status":"ok"}` without calling Content          |
| Content           | `CONTENT_API_URL=http://content:8000/content/v1` on `sayedstack_edge`    |
| Build-time values | `PUBLIC_SITE_URL` (canonical origin), `PUBLIC_ASK_URL` (empty until Ask) |
| Memory            | 256 MB container limit, `NODE_OPTIONS=--max-old-space-size=192`          |

Calling Content over the internal network avoids a TLS hop and the public per-IP rate limit (ADR 0014).
Requests to Content time out after 2.5 s. If Content cannot be reached, blog pages answer `503` with a static
page and `Retry-After: 30`; the home page's latest posts are hidden, and every prerendered page still works.

The server sets the headers nginx used to set (CSP `base-uri`/`frame-ancestors`, COOP, Permissions-Policy,
Referrer-Policy, nosniff, `X-Frame-Options`). Hashed `/_astro/` assets are cached for a year. Traefik adds
HSTS through `security-headers@file` and compresses responses. Blog pages send `Cache-Control: no-cache`, so
a publish shows on the next load. Rendered post bodies are cached in memory by post id and body hash (24 MB),
so an edit never serves a stale body.

`/preview/{id}` renders a draft the dashboard is writing (ADR 0018). It is the only path that may be framed, and
only by `https://dashboard.sayedstack.com`: the server sends that `frame-ancestors` and no `X-Frame-Options`
there, and a second Traefik router (`profile-preview`) uses the shared security headers without `frameDeny`.
Previews are `noindex`, `no-store` and disallowed in `robots.txt`.

The old `/about` and `/work` URLs redirect to the home page in their language. On `SIGTERM` the server stops
accepting connections and drains open requests for up to 10 s.

## Delivery flow

1. The verification workflow runs type checks, unit tests, formatting, the build, the SEO check, and
   Playwright against the built server and the fixture Content API.
2. The deployment workflow builds a production image with the canonical origin.
3. The immutable commit image is pushed to GitHub Container Registry.
4. The reviewed Compose file is copied to `/opt/sayedstack/apps/profile`.
5. The VPS pulls that exact commit image and recreates only this application.
6. The workflow checks the public HTTPS endpoint.

The stackctl registry entry (`infra/apps/profile.json`) records port `4321` and the `/health` path.

Configure the GitHub `production` environment with:

- `SERVER_HOST`
- `SERVER_USER` (`deploy`)
- `SERVER_SSH_KEY`
- `SERVER_HOST_KEY`

Automatic deployment is disabled until the repository variable
`DEPLOY_ENABLED` is set to `true`. A manual `workflow_dispatch` remains
available for the first controlled deployment.

Require manual approval on the production environment until the deployment has
been proven reliable. The site needs no application secret.

## Local container check

```bash
npm run fixture-api &
docker build --build-arg PUBLIC_SITE_URL=https://sayedstack.com -t profile:local .
docker run --rm -p 4321:4321 --read-only --tmpfs /tmp --cap-drop ALL \
  -e CONTENT_API_URL=http://host.docker.internal:4330/content/v1 profile:local
curl --fail http://127.0.0.1:4321/health
curl --fail http://127.0.0.1:4321/blog/
```
