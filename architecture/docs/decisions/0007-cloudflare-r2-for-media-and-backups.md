# ADR 0007: Cloudflare R2 for media and database backups

Status: accepted (2026-12-05); R2 is switched on as the first step of Project 0

## Context
Posts and their images move out of git, so git is no longer a backup. Infra has no database backups yet.
Cloudflare already hosts the DNS.

## Decision
- Media: a public R2 bucket served at `media.sayedstack.com`, written by Content through a storage interface.
- Backups: nightly `pg_dump` of each app database to a separate private R2 bucket; 14 daily and 8 weekly kept;
  failure alerts to Telegram; monthly restore test.

## Alternatives
- Local Docker volume for media: simplest, but needs its own backup and dies with the VPS.
- Backblaze B2 or another S3 provider: equally valid; R2 avoids a second vendor.

## Cost guardrails
R2's free tier (10 GB-month storage, 1M Class A and 10M Class B operations, free egress) covers expected use.
Going over costs cents, so the risk is a runaway bug or uncached abuse, not normal traffic. Guardrails: a
Cloudflare usage notification, upload size limits in Content, backup lifecycle rules, and Cloudflare caching in
front of `media.sayedstack.com`.
