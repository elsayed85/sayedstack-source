# Project 0: Backups and gateway middlewares (infra)

Time box: 2 days · Repo: `~/sayedstack/infra`

## Why

Posts and images are about to move out of git into PostgreSQL and object storage. Infra has no database backups
(`infra/docs/runbook.md`). Also, the API gateway needs shared Traefik middlewares before the first API ships.

## Read first

- `architecture/docs/system-design.md` §3, §10, §12
- `architecture/docs/decisions/0001-traefik-as-api-gateway.md`, `0007-cloudflare-r2-for-media-and-backups.md`
- `infra/README.md`, `infra/docs/runbook.md`, `infra/docs/deploy-an-app.md`, `infra/docs/stackctl.md`

## Prerequisites from Sayed

- Enable Cloudflare R2 and create two buckets: a private one for backups and a public one for media, with the
  custom domain `media.sayedstack.com` on the public one.
- Create two R2 API tokens, each scoped to one bucket with object read/write: one for backups, one for media
  (Content will use it). R2 tokens cannot be write-only, so retention is enforced by bucket lifecycle rules.
- Create the backup key with `age-keygen -pq=false` and keep the private key only in your password manager;
  the server gets the public key (ADR 0008).
- Turn on a Cloudflare usage/billing notification for R2, so any unexpected usage is noticed while it still
  costs cents.
- Add a cache rule for `media.sayedstack.com` so most image requests never reach R2.

## Build

1. **Database backups** (Ansible role): nightly `pg_dump` (custom format) of every `app_*` database, encrypted
   (e.g. `age`), uploaded to the private R2 bucket under `daily/` and, on Sundays, `weekly/`. Retention by R2
   lifecycle rules: 14 days for `daily/`, 8 weeks for `weekly/`. Runs as a systemd timer on the host.
2. **Failure alert**: a failed or missing backup reaches the existing Telegram channel.
3. **Restore runbook + test**: documented restore of one database into a scratch database; perform it once and
   record the result.
4. **Shared gateway middlewares**: enable Traefik's file provider with a dynamic config directory managed by
   Ansible; define `api-ratelimit` (per IP), `api-body-limit`, `security-headers`; apps reference them as
   `name@file`. Document how an app uses them.
5. **Migration step in deploys**: add an optional migration hook to `templates/app/remote-deploy.sh` (run a
   one-off container from the new image before `up`, abort the deploy if it fails). New service repos copy it.
6. **Routing table**: create `architecture/docs/routing.md` listing hosts and path prefixes → owning service,
   plus the operational path convention (`api.sayedstack.com/ops/{service}/health` and `/openapi.json`,
   design §10) with an example Traefik label set using `replacePathRegex`.

## Not doing

Point-in-time recovery/WAL archiving, backing up Redis, a backup UI, changing existing apps' labels.

## Done when

- A backup exists in R2 from a scheduled run, and a restore into a scratch database succeeded and is documented.
- Stopping the backup job (or making it fail) produces a Telegram alert.
- The three middlewares exist and an example label set is documented in `infra/docs/deploy-an-app.md`.

## Could cut if over time

Weekly retention tier (keep daily only), encryption at rest (rely on R2 bucket privacy), with a TODO in the runbook.
