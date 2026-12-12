#!/usr/bin/env python3
"""Back up SayedStack application databases to object storage.

Every ``app_*`` database is dumped inside the PostgreSQL container (so the
``pg_dump`` version always matches the server), verified with ``pg_restore
--list``, encrypted to an age public key and uploaded with rclone. The tool
never deletes backups: retention belongs to the bucket's lifecycle rules.

Commands:
  run      back up every application database (nightly timer)
  check    alert when the last successful backup is too old (hourly timer)
  restore  restore a backup into a scratch database and report; reads the age
           identity from standard input

Configuration comes from environment variables only (see ``BackupConfig`` and
``CheckConfig``).
"""

from __future__ import annotations

import argparse
import logging
import os
import re
import shlex
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from collections.abc import Callable, Mapping, Sequence
from contextlib import ExitStack
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import TextIO

log = logging.getLogger("sayedstack-db-backup")

APP_DATABASE = re.compile(r"^app_[a-z0-9_]{1,59}$")
ROLE_NAME = re.compile(r"^[a-z_][a-z0-9_]{0,62}$")
HEARTBEAT_FILE = "last-success"
ALERTED_FILE = "alerted"
REALERT_AFTER = timedelta(hours=24)
DEFAULT_STATE_DIR = Path("/var/lib/sayedstack-backup")
DEFAULT_CHECK_STATE_DIR = Path("/var/lib/sayedstack-backup-check")
DEFAULT_NOTIFY_COMMAND = Path("/usr/local/bin/sayedstack-notify")
SCRATCH_PREFIX = "rc_"
RCLONE_DIRECTORY_NOT_FOUND = 3
BACKUP_APP_NAME = "sayedstack-db-backup"
RESTORE_APP_NAME = "sayedstack-db-restore"
READY_INTERVAL_SECONDS = 5
WEEKLY_CATCH_UP = timedelta(days=7)
TIMESTAMP_FORMAT = "%Y%m%dT%H%M%SZ"
MIB = 2**20
MAX_IDENTIFIER_LENGTH = 63
IDENTITY_PREFIX = "AGE-SECRET-KEY-1"
COUNT_TABLES = (
    "SELECT count(*) FROM pg_catalog.pg_tables "
    "WHERE schemaname NOT IN ('pg_catalog', 'information_schema')"
)
LIST_APP_DATABASES = (
    "SELECT datname FROM pg_database "
    "WHERE datname LIKE 'app\\_%' AND NOT datistemplate ORDER BY datname"
)


class BackupError(Exception):
    """A backup step failed in a way the operator must look at."""


class ConfigError(BackupError):
    """The environment does not describe a usable configuration."""


class CommandError(BackupError):
    """An external command exited with a non-zero status."""

    def __init__(self, command: Sequence[str], returncode: int, stderr: str):
        self.command = list(command)
        self.returncode = returncode
        self.stderr = stderr
        super().__init__(
            f"`{shlex.join(self.command)}` exited with {returncode}: {stderr.strip()}"
        )


def _required(env: Mapping[str, str], name: str) -> str:
    value = env.get(name, "").strip()
    if not value:
        raise ConfigError(f"{name} is required")
    return value


def _integer(
    env: Mapping[str, str], name: str, default: int, low: int, high: int
) -> int:
    raw = env.get(name, "").strip()
    if not raw:
        return default
    try:
        value = int(raw)
    except ValueError:
        raise ConfigError(f"{name} must be an integer") from None
    if not low <= value <= high:
        raise ConfigError(f"{name} must be between {low} and {high}")
    return value


@dataclass(frozen=True)
class BackupConfig:
    destination: str
    age_recipient: str
    pg_user: str
    compose_project: str = "sayedstack-platform"
    state_dir: Path = DEFAULT_STATE_DIR
    weekly_weekday: int = 7
    min_free_bytes: int = 1024 * MIB
    ready_timeout_seconds: int = 300

    @classmethod
    def from_env(cls, env: Mapping[str, str]) -> BackupConfig:
        destination = _required(env, "BACKUP_DESTINATION")
        recipient = _required(env, "BACKUP_AGE_RECIPIENT")
        if not recipient.startswith("age1"):
            raise ConfigError(
                "BACKUP_AGE_RECIPIENT must be an age public key (age1...)"
            )
        if recipient.startswith("age1pq1"):
            raise ConfigError(
                "BACKUP_AGE_RECIPIENT must be a classic X25519 key "
                "(age-keygen -pq=false): the server's age cannot use post-quantum keys"
            )
        return cls(
            destination=destination.rstrip("/"),
            age_recipient=recipient,
            pg_user=_required(env, "BACKUP_PG_USER"),
            compose_project=env.get("BACKUP_COMPOSE_PROJECT") or cls.compose_project,
            state_dir=Path(env.get("BACKUP_STATE_DIR") or DEFAULT_STATE_DIR),
            weekly_weekday=_integer(env, "BACKUP_WEEKLY_WEEKDAY", 7, 1, 7),
            min_free_bytes=_integer(env, "BACKUP_MIN_FREE_MB", 1024, 0, 2**20) * MIB,
            ready_timeout_seconds=_integer(
                env, "BACKUP_READY_TIMEOUT_SECONDS", 300, 0, 3600
            ),
        )


@dataclass(frozen=True)
class CheckConfig:
    state_dir: Path = DEFAULT_STATE_DIR
    check_state_dir: Path = DEFAULT_CHECK_STATE_DIR
    max_age_hours: int = 26
    notify_command: Path = DEFAULT_NOTIFY_COMMAND

    @classmethod
    def from_env(cls, env: Mapping[str, str]) -> CheckConfig:
        return cls(
            state_dir=Path(env.get("BACKUP_STATE_DIR") or DEFAULT_STATE_DIR),
            check_state_dir=Path(
                env.get("BACKUP_CHECK_STATE_DIR") or DEFAULT_CHECK_STATE_DIR
            ),
            max_age_hours=_integer(env, "BACKUP_MAX_AGE_HOURS", 26, 1, 24 * 14),
            notify_command=Path(
                env.get("BACKUP_NOTIFY_COMMAND") or DEFAULT_NOTIFY_COMMAND
            ),
        )


class Runner:
    """Runs external commands, streaming to and from files when asked."""

    def run(
        self,
        args: Sequence[str],
        *,
        stdin: Path | None = None,
        stdout: Path | None = None,
    ) -> str:
        command = [str(arg) for arg in args]
        with ExitStack() as stack:
            stdin_handle = stack.enter_context(stdin.open("rb")) if stdin else None
            stdout_handle = (
                stack.enter_context(stdout.open("wb")) if stdout else subprocess.PIPE
            )
            try:
                result = subprocess.run(
                    command,
                    stdin=stdin_handle,
                    stdout=stdout_handle,
                    stderr=subprocess.PIPE,
                    check=False,
                )
            except FileNotFoundError as error:
                raise BackupError(f"{command[0]} is not installed") from error
        stderr = result.stderr.decode(errors="replace")
        if result.returncode != 0:
            raise CommandError(command, result.returncode, stderr)
        return result.stdout.decode(errors="replace") if stdout is None else ""


class Postgres:
    """Runs PostgreSQL client tools inside the platform's PostgreSQL container.

    Sessions carry ``application_name`` so a later run can find and stop work
    that an interrupted run left behind: killing ``docker exec`` does not stop
    the process inside the container.
    """

    def __init__(
        self,
        runner: Runner,
        compose_project: str,
        user: str,
        application_name: str = BACKUP_APP_NAME,
    ):
        self.runner = runner
        self.compose_project = compose_project
        self.user = user
        self.application_name = application_name
        self._container: str | None = None

    def container_id(self) -> str:
        if self._container is None:
            output = self.runner.run(
                [
                    "docker",
                    "ps",
                    "--quiet",
                    "--filter",
                    f"label=com.docker.compose.project={self.compose_project}",
                    "--filter",
                    "label=com.docker.compose.service=postgres",
                    "--filter",
                    "status=running",
                ]
            )
            containers = output.split()
            if len(containers) != 1:
                raise BackupError(
                    f"Expected one running PostgreSQL container in Compose project "
                    f"{self.compose_project}, found {len(containers)}"
                )
            self._container = containers[0]
        return self._container

    def _exec(
        self, *command: str, stdin: Path | None = None, stdout: Path | None = None
    ) -> str:
        return self.runner.run(
            [
                "docker",
                "exec",
                "-i",
                "-e",
                f"PGAPPNAME={self.application_name}",
                self.container_id(),
                *command,
            ],
            stdin=stdin,
            stdout=stdout,
        )

    def wait_until_ready(
        self, timeout_seconds: int, sleep: Callable[[float], None] = time.sleep
    ) -> None:
        """Wait for the server to accept connections, for example after a reboot."""
        attempts = timeout_seconds // READY_INTERVAL_SECONDS
        for attempt in range(attempts + 1):
            try:
                self._exec("pg_isready", "-U", self.user, "-d", "postgres", "--quiet")
                return
            except BackupError as error:
                if attempt == attempts:
                    raise BackupError(
                        f"PostgreSQL was not ready after {timeout_seconds} seconds: "
                        f"{error}"
                    ) from error
                if attempt == 0:
                    log.info("Waiting for PostgreSQL to accept connections")
                self._container = None
                sleep(READY_INTERVAL_SECONDS)

    def terminate_leftover_sessions(self) -> None:
        stopped = self.query(
            "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
            f"WHERE application_name = '{self.application_name}' "
            "AND pid <> pg_backend_pid()"
        )
        if stopped:
            log.warning(
                "Stopped %d leftover session(s) from an interrupted run", len(stopped)
            )

    def database_size(self, name: str) -> int:
        (size,) = self.query(f"SELECT pg_database_size('{name}')")
        return int(size)

    def query(self, sql: str, database: str = "postgres") -> list[str]:
        output = self._exec(
            "psql",
            "-U",
            self.user,
            "-d",
            database,
            "-v",
            "ON_ERROR_STOP=1",
            "-AtXc",
            sql,
        )
        return [line for line in output.splitlines() if line]

    def list_app_databases(self) -> list[str]:
        names = self.query(LIST_APP_DATABASES)
        for name in names:
            if not APP_DATABASE.match(name):
                log.warning("Skipping %r: not a valid application database name", name)
        return [name for name in names if APP_DATABASE.match(name)]

    def database_exists(self, name: str) -> bool:
        return self.query(
            f"SELECT datname FROM pg_database WHERE datname = '{name}'"
        ) == [name]

    def dump(self, database: str, target: Path) -> None:
        self._exec(
            "pg_dump",
            "-U",
            self.user,
            "--format=custom",
            "--dbname",
            database,
            stdout=target,
        )

    def verify_dump(self, dump: Path) -> None:
        # Restoring to /dev/null reads every data block, so a truncated dump
        # fails here; `pg_restore --list` reads only the table of contents.
        self._exec("pg_restore", "--file=/dev/null", stdin=dump)

    def recreate_database(self, name: str, owner: str | None = None) -> None:
        self.drop_database(name)
        owner_clause = f' OWNER "{owner}"' if owner else ""
        self.query(f'CREATE DATABASE "{name}"{owner_clause}')

    def drop_database(self, name: str) -> None:
        self.query(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')

    def restore(self, database: str, dump: Path, owner: str | None = None) -> None:
        role = [f"--role={owner}"] if owner else []
        self._exec(
            "pg_restore",
            "-U",
            self.user,
            "--no-owner",
            "--no-acl",
            *role,
            "--exit-on-error",
            "--dbname",
            database,
            stdin=dump,
        )

    def count_tables(self, database: str) -> int:
        (count,) = self.query(COUNT_TABLES, database=database)
        return int(count)


class Storage:
    """Object storage reached through an rclone remote path such as ``r2:bucket``."""

    def __init__(self, runner: Runner, destination: str):
        self.runner = runner
        self.destination = destination

    def upload(self, source: Path, key: str) -> None:
        self.runner.run(
            ["rclone", "copyto", "--quiet", str(source), f"{self.destination}/{key}"]
        )

    def download(self, key: str, target: Path) -> None:
        self.runner.run(
            ["rclone", "copyto", "--quiet", f"{self.destination}/{key}", str(target)]
        )

    def list(self, prefix: str) -> list[str]:
        try:
            output = self.runner.run(
                ["rclone", "lsf", "--files-only", f"{self.destination}/{prefix}"]
            )
        except CommandError as error:
            # Object stores have no directories and list a new prefix as
            # empty; backends with real directories exit 3 instead.
            if error.returncode != RCLONE_DIRECTORY_NOT_FOUND:
                raise
            return []
        return sorted(line for line in output.splitlines() if line)


def encrypt(runner: Runner, recipient: str, source: Path, target: Path) -> None:
    runner.run(
        [
            "age",
            "--encrypt",
            "--recipient",
            recipient,
            "--output",
            str(target),
            str(source),
        ]
    )


def decrypt(runner: Runner, identity: Path, source: Path, target: Path) -> None:
    runner.run(
        ["age", "--decrypt", "--identity", str(identity), "--output", str(target)]
        + [str(source)]
    )


def object_key(tier: str, database: str, when: datetime) -> str:
    timestamp = when.astimezone(UTC).strftime(TIMESTAMP_FORMAT)
    return f"{tier}/{database}/{timestamp}.dump.age"


def write_heartbeat(state_dir: Path, now: datetime) -> None:
    state_dir.mkdir(parents=True, exist_ok=True)
    pending = state_dir / f".{HEARTBEAT_FILE}.tmp"
    pending.write_text(now.astimezone(UTC).isoformat() + "\n")
    pending.chmod(0o644)
    pending.replace(state_dir / HEARTBEAT_FILE)


def _free_bytes(path: Path) -> int:
    return shutil.disk_usage(path).free


def ensure_free_space(
    path: Path, needed: int, free_bytes: Callable[[Path], int], purpose: str
) -> None:
    """Refuse work that could fill the disk PostgreSQL itself writes to."""
    free = free_bytes(path)
    if free < needed:
        raise BackupError(
            f"Not enough free disk space to {purpose}: needs {needed // MIB} MiB "
            f"in {path}, {free // MIB} MiB free"
        )


def _key_time(name: str) -> datetime | None:
    try:
        stamp = datetime.strptime(name.removesuffix(".dump.age"), TIMESTAMP_FORMAT)
    except ValueError:
        return None
    return stamp.replace(tzinfo=UTC)


def backup_tiers(
    storage: Storage, database: str, now: datetime, weekly_weekday: int
) -> list[str]:
    """Daily always; weekly on the weekly weekday, or to catch up when the
    newest weekly copy is more than a week old (a missed Sunday, a new
    database)."""
    if now.isoweekday() == weekly_weekday:
        return ["daily", "weekly"]
    times = [t for t in map(_key_time, storage.list(f"weekly/{database}/")) if t]
    if not times or now - max(times) > WEEKLY_CATCH_UP:
        return ["daily", "weekly"]
    return ["daily"]


def backup_database(
    postgres: Postgres,
    storage: Storage,
    recipient: str,
    database: str,
    tiers: Sequence[str],
    now: datetime,
    workdir: Path,
) -> None:
    dump = workdir / f"{database}.dump"
    encrypted = workdir / f"{database}.dump.age"
    try:
        postgres.dump(database, dump)
        postgres.verify_dump(dump)
        encrypt(postgres.runner, recipient, dump, encrypted)
        dump.unlink()
        for tier in tiers:
            storage.upload(encrypted, object_key(tier, database, now))
    finally:
        dump.unlink(missing_ok=True)
        encrypted.unlink(missing_ok=True)


def run_backup(
    config: BackupConfig,
    runner: Runner,
    now: datetime,
    workdir: Path,
    *,
    free_bytes: Callable[[Path], int] = _free_bytes,
    sleep: Callable[[float], None] = time.sleep,
) -> bool:
    """Back up every application database. Returns True when all of them succeeded."""
    postgres = Postgres(runner, config.compose_project, config.pg_user)
    storage = Storage(runner, config.destination)
    postgres.wait_until_ready(config.ready_timeout_seconds, sleep)
    postgres.terminate_leftover_sessions()

    databases = postgres.list_app_databases()
    failed = []
    for database in databases:
        try:
            # The dump and its encrypted copy exist side by side; custom-format
            # dumps are compressed, so twice the database size is generous.
            needed = 2 * postgres.database_size(database) + config.min_free_bytes
            ensure_free_space(workdir, needed, free_bytes, f"back up {database}")
            tiers = backup_tiers(storage, database, now, config.weekly_weekday)
            backup_database(
                postgres, storage, config.age_recipient, database, tiers, now, workdir
            )
            log.info("Backed up %s to %s", database, " and ".join(tiers))
        except BackupError as error:
            log.error("Backup of %s failed: %s", database, error)
            failed.append(database)

    if failed:
        log.error(
            "%d of %d database backups failed: %s",
            len(failed),
            len(databases),
            ", ".join(failed),
        )
        return False
    if not databases:
        log.info("No application databases exist yet; nothing to back up")
    # Writing to the bucket on every run proves the credentials work even
    # before the first application database exists, and leaves an off-server
    # record of the last success.
    marker = workdir / HEARTBEAT_FILE
    try:
        marker.write_text(now.astimezone(UTC).isoformat() + "\n")
        storage.upload(marker, HEARTBEAT_FILE)
    finally:
        marker.unlink(missing_ok=True)
    write_heartbeat(config.state_dir, now)
    return True


def _read_timestamp(path: Path) -> datetime | None:
    """Read a timezone-aware timestamp; a missing or unreadable file is None."""
    try:
        text = path.read_text().strip()
    except FileNotFoundError:
        return None
    try:
        value = datetime.fromisoformat(text)
    except ValueError:
        value = None
    if value is None or value.tzinfo is None:
        log.warning("Ignoring unreadable timestamp %r in %s", text, path)
        return None
    return value


def check_freshness(
    config: CheckConfig, now: datetime, notify: Callable[[str], None]
) -> None:
    """Alert when the last successful backup is too old, and announce recovery.

    A stale state is reported at most once per day; recovery is reported once.
    """
    last_success = _read_timestamp(config.state_dir / HEARTBEAT_FILE)
    alerted_path = config.check_state_dir / ALERTED_FILE
    last_alert = _read_timestamp(alerted_path)
    max_age = timedelta(hours=config.max_age_hours)

    if last_success is not None and now - last_success <= max_age:
        if last_alert is not None:
            notify(
                "✅ Database backups are succeeding again "
                f"(last success {last_success.isoformat()})."
            )
            alerted_path.unlink()
        return

    if last_alert is not None and now - last_alert < REALERT_AFTER:
        return

    if last_success is None:
        notify("⚠️ A database backup has never succeeded on this server.")
    else:
        hours = int((now - last_success) / timedelta(hours=1))
        notify(
            f"⚠️ No successful database backup for {hours} hours "
            f"(last success {last_success.isoformat()})."
        )
    config.check_state_dir.mkdir(parents=True, exist_ok=True)
    alerted_path.write_text(now.astimezone(UTC).isoformat() + "\n")


def scratch_name(database: str) -> str:
    """Name of the throwaway restore target. It never matches ``app_*``, so the
    nightly backup never picks it up."""
    name = f"{SCRATCH_PREFIX}{database}"
    if len(name) > MAX_IDENTIFIER_LENGTH:
        raise BackupError(f"Scratch database name for {database} would be too long")
    return name


def latest_key(storage: Storage, database: str) -> str:
    prefix = f"daily/{database}/"
    names = storage.list(prefix)
    if not names:
        raise BackupError(f"No daily backups found for {database}")
    return prefix + names[-1]


def _write_private(path: Path, content: str) -> None:
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, "w") as handle:
        handle.write(content)


def restore_check(
    config: BackupConfig,
    runner: Runner,
    database: str,
    identity: str,
    workdir: Path,
    key: str | None = None,
    keep: bool = False,
    owner: str | None = None,
    free_bytes: Callable[[Path], int] = _free_bytes,
) -> list[str]:
    """Restore one backup into a scratch database and return a report.

    With ``owner`` the scratch database and every restored object belong to
    that role, ready to be renamed into place during a real recovery.
    """
    if not APP_DATABASE.match(database):
        raise BackupError(f"{database!r} is not an application database name")
    if owner is not None and not ROLE_NAME.match(owner):
        raise BackupError(f"{owner!r} is not a valid role name")
    scratch = scratch_name(database)
    postgres = Postgres(
        runner, config.compose_project, config.pg_user, RESTORE_APP_NAME
    )
    storage = Storage(runner, config.destination)
    identity_file = workdir / "identity.txt"
    encrypted = workdir / "backup.dump.age"
    dump = workdir / "backup.dump"
    started = time.monotonic()

    try:
        key = key or latest_key(storage, database)
        live = postgres.database_exists(database)
        ensure_free_space(workdir, config.min_free_bytes, free_bytes, "download")
        storage.download(key, encrypted)
        size = encrypted.stat().st_size
        # The decrypted dump sits beside the encrypted one, and the scratch
        # database grows to about the live database's size on the same disk.
        live_size = postgres.database_size(database) if live else 0
        needed = 2 * size + live_size + config.min_free_bytes
        ensure_free_space(workdir, needed, free_bytes, f"restore {database}")
        _write_private(identity_file, identity)
        decrypt(runner, identity_file, encrypted, dump)
        identity_file.unlink()

        postgres.recreate_database(scratch, owner)
        try:
            postgres.restore(scratch, dump, owner)
            restored = postgres.count_tables(scratch)
            current = postgres.count_tables(database) if live else None
        finally:
            if not keep:
                postgres.drop_database(scratch)
    finally:
        for path in (identity_file, encrypted, dump):
            path.unlink(missing_ok=True)

    if restored == 0 and current:
        raise BackupError(f"The restore of {key} produced no tables")
    return [
        f"Backup: {key} ({size} bytes encrypted)",
        f"Restored {restored} tables into {scratch} "
        + (
            f"({database} has {current} now)"
            if current is not None
            else f"({database} does not exist on this server)"
        ),
        f"Duration: {time.monotonic() - started:.1f}s",
        (
            f"Scratch database {scratch} kept; drop it when done."
            if keep
            else f"Scratch database {scratch} dropped."
        ),
    ]


def read_identity(stream: TextIO) -> str:
    identity = stream.read()
    if not any(
        line.strip().startswith(IDENTITY_PREFIX) for line in identity.splitlines()
    ):
        raise BackupError(
            f"Standard input must contain an age identity ({IDENTITY_PREFIX}...)"
        )
    return identity


def notifier(command: Path, runner: Runner) -> Callable[[str], None]:
    def notify(message: str) -> None:
        runner.run([str(command), message])

    return notify


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="sayedstack-db-backup",
        description="Back up, check and restore SayedStack application databases.",
    )
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("run", help="back up every application database")
    commands.add_parser("check", help="alert when backups are stale")
    restore = commands.add_parser(
        "restore",
        help="restore a backup into a scratch database (age identity on stdin)",
    )
    restore.add_argument("--database", required=True, help="for example app_auth")
    restore.add_argument("--key", help="object key; defaults to the newest daily")
    restore.add_argument(
        "--keep", action="store_true", help="keep the scratch database"
    )
    restore.add_argument(
        "--owner", help="role that owns the restored objects, for example app_auth_user"
    )
    return parser


def main(
    argv: Sequence[str] | None = None,
    env: Mapping[str, str] | None = None,
    stdin: TextIO | None = None,
) -> int:
    args = build_parser().parse_args(argv)
    env = os.environ if env is None else env
    runner = Runner()
    try:
        if args.command == "check":
            config = CheckConfig.from_env(env)
            notify = notifier(config.notify_command, runner)
            check_freshness(config, datetime.now(UTC), notify)
            return 0
        if args.command == "run":
            config = BackupConfig.from_env(env)
            with tempfile.TemporaryDirectory(prefix="sayedstack-db-backup-") as work:
                now = datetime.now().astimezone()
                return 0 if run_backup(config, runner, now, Path(work)) else 1
        identity = read_identity(stdin or sys.stdin)
        config = BackupConfig.from_env(env)
        with tempfile.TemporaryDirectory(prefix="sayedstack-db-restore-") as work:
            report = restore_check(
                config,
                runner,
                args.database,
                identity,
                Path(work),
                key=args.key,
                keep=args.keep,
                owner=args.owner,
            )
        for line in report:
            log.info("%s", line)
        return 0
    except BackupError as error:
        log.error("%s", error)
        return 1


def _exit_on_sigterm(signum: int, frame: object) -> None:
    # systemd stops units with SIGTERM (timeout, shutdown, Docker restart).
    # Raising runs every `finally`: child processes are killed, temporary files
    # and scratch databases are removed.
    log.error("Stopped by SIGTERM; cleaning up")
    raise SystemExit(128 + signum)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    signal.signal(signal.SIGTERM, _exit_on_sigterm)
    raise SystemExit(main())
