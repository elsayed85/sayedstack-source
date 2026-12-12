# Small-server runbook

## Check health

```bash
cd /opt/sayedstack/platform
docker compose ps
docker stats --no-stream
df -h
free -h
```

## Check container monitoring

The monitoring role discovers every service declared by the platform Compose
file and by `/opt/sayedstack/apps/*/compose.yml`. Once per minute it publishes:

- whether each expected service has a running container;
- health-check presence and health state;
- aggregate restart count per Compose service;
- CPU and memory percentages for every running container.
- public HTTPS status, response code, and latency for services carrying the
  `sayedstack.monitoring.url` label.

Alloy also sends Docker container logs to Grafana Cloud with `compose_project`,
`compose_service`, and `container` labels. Check the collector locally with:

```bash
systemctl status alloy sayedstack-docker-state.timer
cat /var/lib/sayedstack-monitoring/docker-compose-state.prom
journalctl -u sayedstack-docker-state.service -n 50
```

The state collector preserves the last valid metrics file and exits with an
error if it cannot discover any managed services. This prevents a temporary
Docker or Compose failure from silently replacing useful data with an empty
file.

## Automatic disk housekeeping

`sayedstack-docker-cleanup.timer` runs weekly on Sunday around 04:30. It removes
only unused Docker images and build cache older than seven days. It never
removes running containers, stopped containers, networks, volumes, PostgreSQL
data, or Redis data. Docker container logs are independently capped at three
10 MB files by `/etc/docker/daemon.json`.

```bash
systemctl list-timers sayedstack-docker-cleanup.timer
journalctl -u sayedstack-docker-cleanup.service
docker system df
```

## Grafana operations dashboard

Import `grafana/sayedstack-operations.json` into Grafana to get one platform
view covering host CPU, memory and disk, Compose service state, container CPU
and memory, public endpoint latency, restart activity, and application logs. Use
the `Project` and `Service` dropdowns to isolate every application panel and its
logs while keeping the host-wide panels visible.

## Restart one service

```bash
docker compose restart traefik
```

## Recover a bad platform change

Revert the Git commit, run CI, then execute the manual deployment workflow.
Avoid editing the generated Compose file directly on the server because Ansible
will overwrite it.

## Capacity rule

Do not run all 20 portfolio applications permanently. Stop demo projects that
are not being shown, set container memory limits for heavy AI workers, and call
hosted model APIs instead of attempting to run large models on this VPS.

## Database backups

Every night `sayedstack-db-backup.timer` (03:15 host time, plus up to 20
minutes) backs up every `app_*` database. It first waits up to 5 minutes for
PostgreSQL to accept connections (a run that starts during a reboot or a
container restart still succeeds) and stops any session an interrupted
earlier run left inside the container. Then, for each database:

1. The run checks free disk space: twice the database's size plus 1 GiB must
   be free, or that database fails without touching the disk.
2. `pg_dump --format=custom` runs inside the PostgreSQL container, so the dump
   tool always matches the server version.
3. `pg_restore` reads the whole dump back (into `/dev/null`); a truncated dump
   is never uploaded.
4. `age` encrypts it to the backup public key. The server never holds the
   private key, so a compromised server cannot read old backups.
5. `rclone` uploads it to the private R2 bucket:
   - `daily/<database>/<UTC timestamp>.dump.age` every night;
   - `weekly/<database>/<UTC timestamp>.dump.age` as well on Sundays, and on
     any night when the newest weekly copy is more than a week old (a missed
     Sunday, a new database).

After every database succeeded, the job uploads a `last-success` object to
   the bucket root and writes the same time to
   `/var/lib/sayedstack-backup/last-success`. Because this upload happens on
   every run, a broken token or bucket fails the run even before the first
   application database exists.

One failing database does not stop the others, but the run fails. The tool
never deletes anything: retention is the bucket's lifecycle rules. A run that
systemd stops (the 1-hour limit, a shutdown, a Docker restart) removes its
temporary files and exits with status 143, which alerts like any failure.

Settings with defaults, which can go in `/etc/sayedstack-backup/backup.env`
or be set for one run with `systemctl set-environment`:

| Variable | Default | Meaning |
|---|---|---|
| `BACKUP_READY_TIMEOUT_SECONDS` | `300` | How long to wait for PostgreSQL |
| `BACKUP_MIN_FREE_MB` | `1024` | Disk space a backup or restore must leave free |
| `BACKUP_COMPOSE_PROJECT` | `sayedstack-platform` | Compose project of the PostgreSQL container |

Alerts reach the Telegram channel two ways:

- a failed run triggers `sayedstack-alert@sayedstack-db-backup.service`;
- `sayedstack-db-backup-check.timer` runs hourly and reports when no backup has
  succeeded for 26 hours (repeated once a day while it lasts), then reports the
  recovery. This catches a stopped timer or a server that missed its run.

The backup user belongs to the `docker` group, which is root-equivalent on
this host; the systemd hardening limits mistakes, not a compromised tool.

Not backed up: database roles (recreate them with `make provision-app
APP=<app>`; the passwords live in `secrets/apps/`), Redis, and the `postgres`
maintenance database. Point-in-time recovery is out of scope: the most data a
restore can lose is one day.

### One-time setup

1. In Cloudflare, create a private R2 bucket for backups and an R2 API token
   with Object Read & Write on that bucket only.
2. Add two lifecycle rules to the bucket (R2 → bucket → Settings → Object
   lifecycle rules):
   - prefix `daily/`: delete objects 14 days after upload;
   - prefix `weekly/`: delete objects 56 days (8 weeks) after upload.
3. Add two bucket lock rules with the same prefixes and ages (R2 → bucket →
   Settings → Bucket lock rules). The server's token can write, so without
   them someone who takes over the server could delete or overwrite the
   backups; with them, R2 refuses until the lifecycle rule removes the
   object. Keep each lock age no longer than its lifecycle age.
4. Create the encryption key on your laptop and keep the private half only in
   your password manager:

   ```bash
   age-keygen -pq=false -o backup-identity.txt   # age 1.3+; older age has no -pq flag
   ```

   Store the `AGE-SECRET-KEY-1...` line in the password manager (that single
   line is what you paste during a restore), copy the `# public key: age1...`
   value, then delete the file. The key must be a classic X25519 key:
   Ubuntu 24.04's age cannot encrypt to post-quantum (`age1pq1...`) keys, and
   the tool refuses them.
5. Fill the local secret file. The endpoint is shown on the bucket's settings
   page (EU-jurisdiction buckets use `<account>.eu.r2.cloudflarestorage.com`):

   ```bash
   cp secrets/backup.env.example secrets/backup.env
   ```

6. Apply the monitoring role first (it installs the Telegram notifier), then
   the backups role. The first backup runs during `make backups`, so a wrong
   token or bucket fails the command instead of failing silently at night:

   ```bash
   make monitoring
   make backups
   ```

7. Add the contents of `secrets/backup.env` as the `BACKUP_ENV` GitHub secret
   ([github-deploy.md](github-deploy.md)).

### Check backups

```bash
systemctl list-timers 'sayedstack-db-backup*'
cat /var/lib/sayedstack-backup/last-success
journalctl -u sayedstack-db-backup.service -n 50
journalctl -u sayedstack-db-backup-check.service -n 20
```

Run one now from your laptop with `make backup-now`.

### Alert drills

Failure alert: point the job at a Compose project that does not exist for one
run, with no readiness wait. It fails with "Expected one running PostgreSQL
container" and the alert arrives within a minute:

```bash
sudo systemctl set-environment BACKUP_COMPOSE_PROJECT=alert-drill BACKUP_READY_TIMEOUT_SECONDS=0
sudo systemctl start sayedstack-db-backup.service   # fails on purpose
sudo systemctl unset-environment BACKUP_COMPOSE_PROJECT BACKUP_READY_TIMEOUT_SECONDS
```

Missing-backup alert: run the check with a one-hour limit and a throwaway
state directory, so the real alert state is untouched. Any time after 05:00
the last backup is older than an hour and the alert arrives:

```bash
sudo systemd-run --wait --quiet \
  --property=User=sayedstack-monitor \
  --property=EnvironmentFile=/etc/sayedstack-monitoring/telegram.env \
  --property=PrivateTmp=true \
  --setenv=BACKUP_MAX_AGE_HOURS=1 \
  --setenv=BACKUP_CHECK_STATE_DIR=/tmp/drill \
  /usr/local/bin/sayedstack-db-backup check
```

Stopping the timer for real (`sudo systemctl stop sayedstack-db-backup.timer`)
produces the same alert about 26 hours after the last success.

## Restore test

Run it monthly, and after any change to the backup role:

```bash
make restore-test DB=app_auth
```

Paste the `AGE-SECRET-KEY-1...` line from the password manager when prompted.
It reaches the server over SSH standard input (Ansible pipelining, set in
`ansible/ansible.cfg`, keeps it off the server's disk) and only ever sits in
the tool's private temporary directory. The command downloads the newest
daily backup, decrypts it, restores it into the scratch database
`rc_<database>` (a name the nightly job ignores), compares table counts with
the live database, prints a report and drops the scratch database. Record the
report below.

Before decrypting, it checks that the disk can hold the decrypted dump and a
scratch copy of the live database with 1 GiB to spare, and stops if not.

### Restore test log

| Date | Database | Backup object | Tables restored | Duration | Result |
| --- | --- | --- | --- | --- | --- |
| 2026-12-05 | `app_restoredrill` (throwaway: 2 tables, 1,000 rows each; dropped afterwards) | `daily/app_restoredrill/20261205T205731Z.dump.age` (11,472 bytes) | 2 of 2 | 4.1 s | Passed with the password-manager key |

Production backups have been on since 2026-12-05 (bucket `sayedstack-backups`,
lifecycle and lock rules as above). The same day both alert drills passed
(failure alert, and missing-backup alert with its recovery message), and the
restore above proved the stored key decrypts production backups. Run the next
restore test on `app_auth` once it holds data.

## Recover a lost database

1. Stop the application so nothing writes to the database:
   `./stackctl stop <app>`.
2. Restore into a scratch database owned by the app's role, and keep it. This
   uses the newest daily backup; for an older one, add
   `KEY=daily/app_auth/<timestamp>.dump.age` (list them in the R2 dashboard):

   ```bash
   make restore-test DB=app_auth KEEP=1 OWNER=app_auth_user
   ```

3. On the server, swap it into place. The old copy's new name does not start
   with `app_`, so the nightly job will not back it up. If the database was
   dropped rather than damaged, leave out the first `ALTER DATABASE` line:

   ```bash
   cd /opt/sayedstack/platform
   docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1' <<'SQL'
   ALTER DATABASE app_auth RENAME TO broken_app_auth_20261206;
   ALTER DATABASE rc_app_auth RENAME TO app_auth;
   REVOKE ALL ON DATABASE app_auth FROM PUBLIC;
   GRANT CONNECT, TEMPORARY ON DATABASE app_auth TO app_auth_user;
   SQL
   ```

4. Start the application (`./stackctl start <app>`), check it, and drop the
   `broken_` copy once you are sure it is not needed.
