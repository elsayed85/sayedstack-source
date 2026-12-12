# Project 0: Backups and gateway middlewares — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Nightly encrypted PostgreSQL backups to R2 with failure and missing-backup alerts and a tested restore,
shared Traefik middlewares, a migration step in the app deploy script, and the platform routing table.

**Architecture:** A single stdlib-only Python tool (`sayedstack-db-backup run|check|restore`) runs on the host
under systemd timers. It dumps every `app_*` database inside the PostgreSQL container (`docker exec`, so the
`pg_dump` version always matches the server), verifies each dump, encrypts it to an `age` public key and uploads
it with `rclone` (S3 API) to R2. Systemd `OnFailure=` reports failed runs; an hourly `check` reports stale
backups. Traefik gains a file provider whose directory Ansible manages; three middlewares live there.

**Tech Stack:** Ansible, systemd, Python 3.11+ stdlib, `age` and `rclone` (Ubuntu 24.04 packages), Traefik v3.6
file + Docker providers, Bash, `unittest`.

**Spec:** `architecture/projects/00-infra-backups-gateway.md`, `architecture/docs/system-design.md` §3, §10, §12,
ADRs 0001 and 0007.

## Global constraints

- Retention by R2 lifecycle rules: 14 days for `daily/`, 8 weeks (56 days) for `weekly/`. The tool never deletes.
- Weekly copy on Sundays (host timezone `Europe/Berlin`).
- Alerts go to the existing Telegram channel (`/etc/sayedstack-monitoring/telegram.env`).
- Apps reference middlewares as `name@file`: `api-ratelimit`, `api-body-limit`, `security-headers`.
- `/internal/*` is never routed by Traefik. DNS is not proxied, so per-IP limits use the TCP remote address.
- No secrets in Git, command arguments or logs. Secrets live in gitignored `secrets/*.env`.
- Don't push to `main`. Work on branch `project-0-backups-gateway` in `infra` and `architecture`.
- Not doing: PITR/WAL archiving, Redis backups, a backup UI, changing existing apps' labels.

## Decisions taken here

- **age public-key encryption.** The server holds only the recipient (public key); the identity (private key)
  lives in Sayed's password manager and is supplied over SSH stdin for a restore. A compromised VPS cannot read
  old backups. Recorded as architecture ADR 0008; design §12 and the brief's prerequisite are updated to match.
- **Classic X25519 age keys** (found while building): age 1.3+ generates post-quantum keys by default, which
  Ubuntu 24.04's age 1.1 cannot use. Keys are made with `age-keygen -pq=false`; the tool rejects `age1pq1`.
- **`restore --owner ROLE`** (added while writing the recovery runbook): restored objects belong to the app's
  role, so a recovered database can be renamed into place.
- **Verify before upload.** Each dump is read back with `pg_restore --file=/dev/null` before encryption
  (review found `--list` misses truncation), so a truncated dump
  is never uploaded as a valid backup. One failing database does not stop the others, but the run fails.
- **Object key:** `{tier}/{database}/{UTC yyyymmddTHHMMSSZ}.dump.age`, e.g.
  `daily/app_auth/20261206T021500Z.dump.age`. Sortable per database, never overwritten.
- **Heartbeat:** `/var/lib/sayedstack-backup/last-success` (ISO-8601 UTC, mode 0644), written only when every
  database succeeded. Zero `app_*` databases is a successful run.
- **Stale check:** hourly; stale after 26 hours; alerts at most once per 24 hours; one recovery message.
- **Scratch restore database:** `rc_<database>` (never matches `app_%`, so never backed up), dropped
  after the check unless `--keep`.
- **Migrations:** an app opts in by declaring a Compose service named `migrate` under profile `migrate`.
  `remote-deploy.sh` runs `compose run --rm migrate` after `pull` and before `up`; a failure aborts the deploy
  and restores the previous files.
- **Body limit 1 MiB** for JSON APIs; an upload route defines its own router-level limit in its labels.
  **Rate limit** 10 requests/second average, burst 50, per client IP.
- **Stability (second review):** wait up to 5 minutes for PostgreSQL; stop sessions an interrupted run left
  behind (sessions are tagged `sayedstack-db-backup` / `sayedstack-db-restore`); refuse a dump or restore that
  would leave under 1 GiB free; take a weekly copy whenever the newest is over a week old; SIGTERM cleans up and
  exits 143; a corrupt timestamp file alerts instead of crashing; a missing program or a not-yet-existing
  prefix is handled.
- **Bucket lock rules** on `daily/` and `weekly/` (same ages as the lifecycle rules): the server's token can
  write, so only R2 can stop a compromised server deleting backups. ADR 0008 is corrected to say so.
- **Custom tool over a packaged one:** restic/borg/kopia and the pg_dump-to-S3 images keep their decryption
  secret on the server, which ADR 0008 rules out; pgBackRest/WAL-G restore whole clusters and need WAL
  archiving. The tool only joins `pg_dump`, `age` and `rclone`. Recorded in ADR 0008.

## Review focus

1. A scratch restore database named like `app_*` would be dumped nightly → restore test asserts the name.
2. A truncated or failed `pg_dump` must never reach R2 → run test with a failing verify asserts no upload.
3. One broken database must not block the others yet must alert → run test asserts the other upload, exit 1,
   no heartbeat.
4. `$1` in a `replacePathRegex` label is eaten by Compose interpolation → the gateway fixture uses `$${1}` and
   the test asserts the rewritten path.
5. The Telegram bot token must not appear in process arguments → notifier test asserts argv.

---

### Task 1: Telegram notifier and generic failure alert (monitoring role)

**Files:**
- Create: `ansible/roles/monitoring/files/sayedstack-notify`
- Create: `ansible/roles/monitoring/templates/sayedstack-alert@.service.j2`
- Modify: `ansible/roles/monitoring/tasks/main.yml` (install both)
- Test: `tests/test_notify.py`

**Interfaces:**
- Produces: `sayedstack-notify MESSAGE` (env `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`; optional
  `TELEGRAM_API_URL`, default `https://api.telegram.org`); exit 0 on Telegram `ok:true`, non-zero otherwise.
- Produces: `sayedstack-alert@<unit>.service`, used as `OnFailure=sayedstack-alert@%n.service`.

- [ ] Write `tests/test_notify.py`: run the script with a fake `curl` on `PATH` that records argv and stdin.
  `test_sends_message_without_token_in_arguments` (token absent from argv, present in the stdin config,
  `text=<message>` and `chat_id` passed), `test_fails_when_telegram_rejects` (fake prints `{"ok":false}` → exit
  non-zero), `test_requires_message`.
- [ ] Run `python -m unittest tests.test_notify` → FAIL (script missing).
- [ ] Implement the Bash script: `curl --config -` carries the URL with the token (the pattern of
  `scripts/configure-telegram.sh`), `--data-urlencode` for chat id and text, check `"ok":true`.
- [ ] Run the test → PASS. Add the unit template (oneshot, `User=sayedstack-monitor`,
  `EnvironmentFile=/etc/sayedstack-monitoring/telegram.env`, message names `%i`, `%H` and a `journalctl` hint)
  and the two install tasks.
- [ ] Commit `Add a shared Telegram notifier and unit failure alert`.

### Task 2: Backup tool — configuration and nightly run

**Files:**
- Create: `ansible/roles/database_backup/files/sayedstack_db_backup.py`
- Test: `tests/test_db_backup.py` (loads the module by path with `importlib.util`)

**Interfaces:**
- `class ConfigError(Exception)`, `class CommandError(Exception)` (carries `args`, `returncode`, `stderr`).
- `class Runner: run(args: Sequence[str], *, stdin: Path | None = None, stdout: Path | None = None,
  input_text: str | None = None) -> str` — returns captured stdout when `stdout` is None; raises `CommandError`.
- `BackupConfig.from_env(env: Mapping[str, str]) -> BackupConfig` with fields `destination`
  (`BACKUP_DESTINATION`, required), `age_recipient` (`BACKUP_AGE_RECIPIENT`, required, starts with `age1`),
  `pg_user` (`BACKUP_PG_USER`, required), `compose_project` (`BACKUP_COMPOSE_PROJECT`, default
  `sayedstack-platform`), `state_dir` (`BACKUP_STATE_DIR`, default `/var/lib/sayedstack-backup`),
  `weekly_weekday` (`BACKUP_WEEKLY_WEEKDAY`, ISO, default 7).
- `class Postgres(runner, compose_project, user)`: `container_id() -> str` (by labels
  `com.docker.compose.project` + `com.docker.compose.service=postgres`, exactly one running),
  `list_app_databases() -> list[str]`, `dump(database, target: Path)`, `verify_dump(dump: Path)`.
- `object_key(tier: str, database: str, when: datetime) -> str`.
- `run_backup(config, runner, now: datetime, workdir: Path) -> bool` (True when every database succeeded).

- [ ] Write tests with a `FakeRunner` that records commands and simulates docker/age/rclone:
  `test_config_reports_missing_variable`, `test_config_rejects_non_age_recipient`,
  `test_object_key_uses_utc_timestamp` (`2026-12-06 03:15 Europe/Berlin` →
  `daily/app_auth/20261206T021500Z.dump.age`), `test_weekday_run_uploads_daily_only`,
  `test_sunday_run_also_uploads_weekly`, `test_failed_verify_is_never_uploaded`,
  `test_one_failing_database_does_not_stop_the_others` (other db uploaded, returns False, no heartbeat),
  `test_no_app_databases_is_success`, `test_heartbeat_written_world_readable_on_success`,
  `test_workdir_is_empty_after_run` (no plaintext left), `test_requires_exactly_one_postgres_container`.
- [ ] Run → FAIL. Implement until PASS. `ruff` and `black --check` clean.
- [ ] Commit `Add the database backup run command`.

### Task 3: Backup tool — freshness check

**Interfaces:**
- `CheckConfig.from_env(env) -> CheckConfig`: `state_dir` (as above), `check_state_dir`
  (`BACKUP_CHECK_STATE_DIR`, default `/var/lib/sayedstack-backup-check`), `max_age_hours`
  (`BACKUP_MAX_AGE_HOURS`, default 26), `notify_command` (`BACKUP_NOTIFY_COMMAND`, default
  `/usr/local/bin/sayedstack-notify`).
- `check_freshness(config, now: datetime, notify: Callable[[str], None]) -> None`.

- [ ] Tests: `test_fresh_backup_sends_nothing`, `test_stale_backup_alerts_once`,
  `test_stale_backup_realerts_after_a_day`, `test_missing_heartbeat_alerts_never_succeeded`,
  `test_recovery_is_announced_once`.
- [ ] Run → FAIL. Implement → PASS. Commit `Add the backup freshness check`.

### Task 4: Backup tool — restore check and CLI

**Interfaces:**
- `Postgres`: `recreate_database(name)`, `drop_database(name)`, `restore(database, dump: Path)`,
  `count_tables(database) -> int`.
- `scratch_name(database: str) -> str` → `rc_<database>`.
- `restore_check(config, runner, database: str, identity: str, workdir: Path, key: str | None = None,
  keep: bool = False) -> list[str]` (report lines). Picks the newest `daily/<database>/` object when `key` is None.
- `main(argv: Sequence[str] | None = None) -> int`: subcommands `run`, `check`, `restore --database NAME
  [--key KEY] [--keep]` (identity on stdin).

- [ ] Tests: `test_restore_uses_newest_daily_object`, `test_scratch_name_never_matches_app_prefix`,
  `test_restore_drops_scratch_database_unless_kept`, `test_identity_file_is_private_and_removed`,
  `test_restore_rejects_invalid_database_name`, `test_restore_fails_when_no_tables_restored`,
  `test_main_rejects_identity_that_is_not_an_age_key`.
- [ ] Run → FAIL. Implement → PASS. Commit `Add the restore check command`.

### Task 5: Backup round trip against real tools

**Files:**
- Create: `tests/integration/__init__.py`, `tests/integration/test_db_backup_roundtrip.py`

- [ ] Test (skipped unless `SAYEDSTACK_INTEGRATION=1`): start `postgres:17-alpine` with Compose labels for a
  test project, create `app_demo` (two tables, rows) and `other_db`, generate an age key, run
  `run` with `BACKUP_DESTINATION` set to a local rclone path, assert one `daily/app_demo/*.dump.age` object, no
  `other_db` object, the `age-encryption.org/v1` header and the heartbeat; then `restore --keep` and assert the
  rows in `rc_app_demo`.
- [ ] Run with real `docker`, `age`, `rclone` → PASS. Commit `Add a backup and restore round-trip test`.

### Task 6: Ansible role, playbooks and operator commands

**Files:**
- Create: `ansible/roles/database_backup/{tasks/main.yml,handlers/main.yml}`, templates `backup.env.j2`,
  `sayedstack-db-backup.{service,timer}.j2`, `sayedstack-db-backup-check.{service,timer}.j2`
- Create: `ansible/playbooks/backups.yml`, `ansible/playbooks/restore-test.yml`, `secrets/backup.env.example`
- Modify: `Makefile` (`backups`, `backup-now`, `restore-test DB=…`, `test`, `test-integration`),
  `.github/workflows/ci.yml`, `.github/workflows/deploy.yml` (`BACKUP_ENV`), `scripts/doctor.sh`

- [ ] Role: validate local `secrets/backup.env` and `POSTGRES_ADMIN_USER`; require the monitoring role's
  notifier; install `age` and `rclone`; system user `sayedstack-backup` in group `docker`; render
  `/etc/sayedstack-backup/backup.env` (0640, `RCLONE_CONFIG_R2_*` with provider `Cloudflare` and
  `NO_CHECK_BUCKET=true`); install the tool; timers `03:15` (+20 min random, persistent) and hourly; run the first
  backup when no heartbeat exists. Units are hardened (`ProtectSystem=strict`, `PrivateTmp`, `NoNewPrivileges`).
- [ ] `restore-test.yml` prompts for the identity (hidden), passes it on stdin to `systemd-run --pipe --wait`
  under the backup unit's user and environment, with `no_log` on that task, then prints the report.
- [ ] Verify: `ansible-playbook --syntax-check` for both playbooks, `ansible-lint` on the role, CI runs the unit
  tests (now including `ansible/roles/database_backup/files`) and an integration job.
- [ ] Commit `Add the database backup Ansible role`.

### Task 7: Shared gateway middlewares

**Files:**
- Create: `ansible/roles/platform/files/traefik/dynamic/middlewares.yml`
- Modify: `ansible/roles/platform/tasks/main.yml`, `ansible/roles/platform/templates/compose.yml.j2`
- Create: `tests/integration/gateway/compose.yml`, `tests/integration/test_gateway.py`

- [ ] Test (integration): Compose fixture runs `traefik:v3.6` with the real dynamic directory and the Docker
  provider (constrained to the fixture project) plus `traefik/whoami` carrying the documented label set for
  `api.sayedstack.com` (TLS labels omitted). `test_security_headers_present`,
  `test_ops_health_path_is_rewritten` (`/ops/content/health` reaches the backend as `/health`),
  `test_internal_paths_are_not_routed` (404), `test_oversized_body_rejected` (2 MiB → 413, 100 KiB → 200),
  `test_rate_limit_rejects_bursts` (429 within 150 rapid requests).
- [ ] Run → FAIL (no middlewares). Write `middlewares.yml` → PASS.
- [ ] Platform role copies the directory to `{{ platform_root }}/traefik/dynamic`; Traefik mounts it read-only
  with `--providers.file.directory=/etc/traefik/dynamic --providers.file.watch=true`. Render the template once
  locally and run `docker compose config --quiet`.
- [ ] Commit `Add shared Traefik gateway middlewares`.

### Task 8: Migration step in the deploy script

**Files:** Modify `templates/app/remote-deploy.sh`, `scripts/test-remote-deploy.sh`

- [ ] Extend the test: `migrate` service present → log order `pull`, `run --rm migrate`, `up`; migration fails →
  exit 1, no `up` with the candidate image, previous `compose.yml` and `.image.env` restored; no `migrate`
  service → no `run`.
- [ ] Run → FAIL. Implement `run_migrations` → PASS. Commit `Run optional migrations before starting a release`.

### Task 9: Documentation and architecture

- [ ] `infra/docs/runbook.md`: backups (layout, retention rules to set in R2, key handling, status commands,
  failure drills), restore test procedure and a restore-test log; `deploy-an-app.md`: middlewares, example label
  set, migrations; `secrets.md`, `github-deploy.md`, `README.md`.
- [ ] `architecture/docs/routing.md` (hosts, `api.` prefixes, ops convention, label example), ADR 0008, design
  §12 and brief prerequisite wording, `architecture/README.md` link.
- [ ] Commit per repo.

### Task 10: Verification and review

- [ ] Run all unit tests, both integration tests, the remote-deploy test, syntax checks, `ansible-lint`,
  `black`, `ruff`. Fresh reviewer on the whole branch. Production steps (deploy, first scheduled backup, restore
  test record, failure drill) wait for Sayed's R2 prerequisites and go-ahead.
