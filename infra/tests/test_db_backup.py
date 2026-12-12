import importlib.util
import io
import re
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

REPO_ROOT = Path(__file__).resolve().parents[1]
TOOL_PATH = REPO_ROOT / "ansible/roles/database_backup/files/sayedstack_db_backup.py"
BERLIN = ZoneInfo("Europe/Berlin")
SATURDAY = datetime(2026, 12, 5, 3, 15, tzinfo=BERLIN)
SUNDAY = datetime(2026, 12, 6, 3, 15, tzinfo=BERLIN)
HEADER = b"age-encryption.org/v1\n"
IDENTITY = "# created: 2026-12-05\nAGE-SECRET-KEY-1QQQQ\n"
RECIPIENT = "age1qyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqs3290gq"


def load_tool():
    spec = importlib.util.spec_from_file_location("sayedstack_db_backup", TOOL_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


tool = load_tool()


class FakeRunner:
    """Simulates docker, age and rclone well enough to observe the tool's effects."""

    def __init__(self, databases=("app_auth", "app_content"), containers=("pg1",)):
        self.databases = list(databases)
        self.containers = list(containers)
        self.failing_dumps = set()
        self.failing_verifies = set()
        self.failing_uploads = set()
        self.not_ready_attempts = 0
        self.sizes = {}
        self.leftover_sessions = 0
        self.app_names = []
        self.seeded = set()
        self.remote = {}
        self.tables = {}
        self.statements = []
        self.restored = []
        self.identity_seen = None
        self.commands = []

    def run(self, args, *, stdin=None, stdout=None):
        args = [str(arg) for arg in args]
        self.commands.append(args)
        if args[:2] == ["docker", "ps"]:
            return "".join(f"{container}\n" for container in self.containers)
        if args[:2] == ["docker", "exec"]:
            container = args.index(self.containers[0])
            self.app_names.append(args[args.index("-e") + 1])
            return self._exec(args[container + 1 :], stdin, stdout)
        if args[0] == "age":
            return self._age(args)
        if args[0] == "rclone":
            return self._rclone(args)
        raise AssertionError(f"unexpected command: {args}")

    def _age(self, args):
        source = Path(args[-1])
        output = Path(args[args.index("--output") + 1])
        if "--decrypt" in args:
            identity = Path(args[args.index("--identity") + 1])
            self.identity_seen = (identity.read_text(), identity.stat().st_mode & 0o777)
            output.write_bytes(source.read_bytes().removeprefix(HEADER))
        else:
            output.write_bytes(HEADER + source.read_bytes())
        return ""

    def _rclone(self, args):
        if args[1] == "lsf":
            prefix = args[-1].rstrip("/") + "/"
            names = [
                k.removeprefix(prefix) for k in self.remote if k.startswith(prefix)
            ]
            return "".join(f"{name}\n" for name in sorted(names))
        source, destination = args[-2:]
        if source in self.remote:
            Path(destination).write_bytes(self.remote[source])
            return ""
        if destination.rsplit("/", 1)[-1] in self.failing_uploads:
            raise tool.CommandError(args, 1, "AccessDenied")
        self.remote[destination] = Path(source).read_bytes()
        return ""

    def _exec(self, command, stdin, stdout):
        program = command[0]
        if program == "pg_isready":
            if self.not_ready_attempts:
                self.not_ready_attempts -= 1
                raise tool.CommandError(command, 2, "no response")
            return ""
        if program == "psql":
            return self._psql(command[command.index("-d") + 1], command[-1])
        if program == "pg_dump":
            database = command[command.index("--dbname") + 1]
            if database in self.failing_dumps:
                raise tool.CommandError(command, 1, "pg_dump: connection failed")
            Path(stdout).write_bytes(f"PGDMP {database}".encode())
            return ""
        if program == "pg_restore" and "--file=/dev/null" in command:
            database = Path(stdin).read_bytes().decode().split()[-1]
            if database in self.failing_verifies:
                raise tool.CommandError(command, 1, "pg_restore: unexpected EOF")
            return ""
        if program == "pg_restore":
            self.restored.append(command[command.index("--dbname") + 1])
            return ""
        raise AssertionError(f"unexpected container command: {command}")

    def _psql(self, database, sql):
        if database != "postgres" and database not in self.databases:
            raise tool.CommandError(
                ["psql"], 2, f'database "{database}" does not exist'
            )
        if "pg_terminate_backend" in sql:
            self.statements.append(sql)
            return "t\n" * self.leftover_sessions
        if "pg_database_size" in sql:
            name = re.search(r"pg_database_size\('([^']+)'\)", sql).group(1)
            return f"{self.sizes.get(name, 1000)}\n"
        if "pg_database" in sql:
            wanted = re.search(r"datname = '([^']+)'", sql)
            names = [wanted.group(1)] if wanted else self.databases
            return "".join(f"{name}\n" for name in names if name in self.databases)
        if "pg_tables" in sql:
            source = database.removeprefix("rc_")
            return f"{self.tables.get(database, self.tables.get(source, 3))}\n"
        self.statements.append(sql)
        created = re.match(r'CREATE DATABASE "([^"]+)"', sql)
        dropped = re.match(r'DROP DATABASE IF EXISTS "([^"]+)"', sql)
        if created:
            self.databases.append(created.group(1))
        if dropped and dropped.group(1) in self.databases:
            self.databases.remove(dropped.group(1))
        return ""

    def uploaded_keys(self, destination):
        """Backup objects only; the run marker is checked separately."""
        prefix = f"{destination}/"
        return sorted(
            key.removeprefix(prefix)
            for key in self.remote
            if key.endswith(".dump.age") and key not in self.seeded
        )

    def seed(self, key):
        """Pretend an object already exists from an earlier run."""
        self.remote[key] = HEADER + b"earlier"
        self.seeded.add(key)


def backup_config(state_dir, **overrides):
    env = {
        "BACKUP_DESTINATION": "r2:sayedstack-backups",
        "BACKUP_AGE_RECIPIENT": RECIPIENT,
        "BACKUP_PG_USER": "platform_admin",
        "BACKUP_STATE_DIR": str(state_dir),
    }
    env.update(overrides)
    return tool.BackupConfig.from_env(env)


class TemporaryDirs(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        self.state_dir = root / "state"
        self.workdir = root / "work"
        self.check_state_dir = root / "check"
        for directory in (self.state_dir, self.workdir, self.check_state_dir):
            directory.mkdir()


class BackupConfigTests(unittest.TestCase):
    def test_config_reports_missing_variable(self):
        with self.assertRaisesRegex(tool.ConfigError, "BACKUP_PG_USER"):
            tool.BackupConfig.from_env(
                {"BACKUP_DESTINATION": "r2:bucket", "BACKUP_AGE_RECIPIENT": RECIPIENT}
            )

    def test_config_rejects_non_age_recipient(self):
        with self.assertRaisesRegex(tool.ConfigError, "BACKUP_AGE_RECIPIENT"):
            backup_config(Path("/unused"), BACKUP_AGE_RECIPIENT="AGE-SECRET-KEY-1ABC")

    def test_config_rejects_post_quantum_recipient(self):
        # Ubuntu 24.04 ships age 1.1, which cannot encrypt to age1pq1 recipients.
        with self.assertRaisesRegex(tool.ConfigError, "X25519"):
            backup_config(Path("/unused"), BACKUP_AGE_RECIPIENT="age1pq1" + "q" * 60)

    def test_config_defaults(self):
        config = backup_config(Path("/state"))
        self.assertEqual(config.compose_project, "sayedstack-platform")
        self.assertEqual(config.weekly_weekday, 7)


class ObjectKeyTests(unittest.TestCase):
    def test_object_key_uses_utc_timestamp(self):
        self.assertEqual(
            tool.object_key("daily", "app_auth", SUNDAY),
            "daily/app_auth/20261206T021500Z.dump.age",
        )


LAST_SUNDAY = "20261129T021500Z"


class RunBackupTests(TemporaryDirs):
    def run_backup(self, runner, now=SATURDAY, free=10**12, weekly_seeded=True):
        if weekly_seeded:
            for database in runner.databases:
                runner.seed(
                    f"r2:sayedstack-backups/weekly/{database}/{LAST_SUNDAY}.dump.age"
                )
        self.sleeps = []
        config = backup_config(self.state_dir)
        return tool.run_backup(
            config,
            runner,
            now,
            self.workdir,
            free_bytes=lambda path: free,
            sleep=self.sleeps.append,
        )

    def test_weekday_run_uploads_daily_only(self):
        runner = FakeRunner()

        self.assertTrue(self.run_backup(runner))

        self.assertEqual(
            runner.uploaded_keys("r2:sayedstack-backups"),
            [
                "daily/app_auth/20261205T021500Z.dump.age",
                "daily/app_content/20261205T021500Z.dump.age",
            ],
        )

    def test_sunday_run_also_uploads_weekly(self):
        runner = FakeRunner(databases=["app_auth"])

        self.assertTrue(self.run_backup(runner, now=SUNDAY))

        self.assertEqual(
            runner.uploaded_keys("r2:sayedstack-backups"),
            [
                "daily/app_auth/20261206T021500Z.dump.age",
                "weekly/app_auth/20261206T021500Z.dump.age",
            ],
        )

    def test_first_backup_of_a_database_starts_its_weekly_series(self):
        runner = FakeRunner(databases=["app_auth"])

        self.run_backup(runner, weekly_seeded=False)

        self.assertIn(
            "weekly/app_auth/20261205T021500Z.dump.age",
            runner.uploaded_keys("r2:sayedstack-backups"),
        )

    def test_missed_sunday_weekly_is_caught_up(self):
        runner = FakeRunner(databases=["app_auth"])
        runner.seed("r2:sayedstack-backups/weekly/app_auth/20261122T021500Z.dump.age")
        monday = datetime(2026, 12, 7, 3, 15, tzinfo=BERLIN)

        self.run_backup(runner, now=monday, weekly_seeded=False)

        self.assertIn(
            "weekly/app_auth/20261207T021500Z.dump.age",
            runner.uploaded_keys("r2:sayedstack-backups"),
        )

    def test_waits_for_postgres_to_accept_connections(self):
        runner = FakeRunner(databases=["app_auth"])
        runner.not_ready_attempts = 3

        self.assertTrue(self.run_backup(runner))

        self.assertEqual(self.sleeps, [5, 5, 5])

    def test_gives_up_when_postgres_never_becomes_ready(self):
        runner = FakeRunner(databases=["app_auth"])
        runner.not_ready_attempts = 1000

        with self.assertRaisesRegex(tool.BackupError, "not ready after 300 seconds"):
            self.run_backup(runner)

        self.assertEqual(len(self.sleeps), 60)

    def test_stops_sessions_left_by_an_interrupted_run(self):
        runner = FakeRunner(databases=["app_auth"])
        runner.leftover_sessions = 1

        with self.assertLogs("sayedstack-db-backup", "WARNING") as logs:
            self.run_backup(runner)

        self.assertIn("leftover", "\n".join(logs.output))
        (terminate,) = [s for s in runner.statements if "pg_terminate_backend" in s]
        self.assertIn("application_name = 'sayedstack-db-backup'", terminate)
        self.assertEqual(set(runner.app_names), {"PGAPPNAME=sayedstack-db-backup"})

    def test_refuses_to_fill_the_disk(self):
        runner = FakeRunner(databases=["app_auth", "app_content"])
        runner.sizes = {"app_auth": 5 * 2**30, "app_content": 10 * 2**20}

        with self.assertLogs("sayedstack-db-backup", "ERROR") as logs:
            self.assertFalse(self.run_backup(runner, free=4 * 2**30))

        self.assertIn("Not enough free disk space", "\n".join(logs.output))
        self.assertEqual(
            runner.uploaded_keys("r2:sayedstack-backups"),
            ["daily/app_content/20261205T021500Z.dump.age"],
        )
        self.assertFalse(
            any("app_auth" in c for c in runner.commands if "pg_dump" in c)
        )

    def test_uploads_are_encrypted(self):
        runner = FakeRunner(databases=["app_auth"])

        self.run_backup(runner)

        (content,) = [v for k, v in runner.remote.items() if "/daily/" in k]
        self.assertTrue(content.startswith(b"age-encryption.org/v1\n"))

    def test_successful_run_uploads_a_marker_even_without_databases(self):
        # Writing to R2 on every run proves the token and bucket work before the
        # first application database exists.
        runner = FakeRunner(databases=[])

        self.assertTrue(self.run_backup(runner))

        self.assertEqual(
            runner.remote["r2:sayedstack-backups/last-success"],
            b"2026-12-05T02:15:00+00:00\n",
        )

    def test_failed_marker_upload_fails_the_run(self):
        runner = FakeRunner(databases=[])
        runner.failing_uploads.add("last-success")

        with self.assertRaisesRegex(tool.BackupError, "AccessDenied"):
            self.run_backup(runner)

        self.assertFalse((self.state_dir / "last-success").exists())
        self.assertEqual(list(self.workdir.iterdir()), [])

    def test_verify_reads_the_whole_dump(self):
        # pg_restore --list reads only the table of contents and misses a
        # truncated dump; restoring to /dev/null reads every data block.
        runner = FakeRunner(databases=["app_auth"])

        self.run_backup(runner)

        (verify,) = [c for c in runner.commands if "pg_restore" in c]
        self.assertIn("--file=/dev/null", verify)
        self.assertNotIn("--list", verify)

    def test_failed_verify_is_never_uploaded(self):
        runner = FakeRunner(databases=["app_auth"])
        runner.failing_verifies.add("app_auth")

        with self.assertLogs("sayedstack-db-backup", "ERROR"):
            self.assertFalse(self.run_backup(runner))

        self.assertEqual(runner.uploaded_keys("r2:sayedstack-backups"), [])
        self.assertNotIn("r2:sayedstack-backups/last-success", runner.remote)

    def test_one_failing_database_does_not_stop_the_others(self):
        runner = FakeRunner(databases=["app_auth", "app_content"])
        runner.failing_dumps.add("app_auth")

        with self.assertLogs("sayedstack-db-backup", "ERROR") as logs:
            self.assertFalse(self.run_backup(runner))

        self.assertEqual(
            runner.uploaded_keys("r2:sayedstack-backups"),
            ["daily/app_content/20261205T021500Z.dump.age"],
        )
        self.assertIn("app_auth", "\n".join(logs.output))
        self.assertFalse((self.state_dir / "last-success").exists())

    def test_ignores_databases_outside_the_app_prefix(self):
        runner = FakeRunner(databases=["app_auth", "postgres", "rc_app_auth"])

        self.run_backup(runner)

        self.assertEqual(
            runner.uploaded_keys("r2:sayedstack-backups"),
            ["daily/app_auth/20261205T021500Z.dump.age"],
        )

    def test_warns_about_app_databases_it_cannot_back_up(self):
        runner = FakeRunner(databases=["app_auth", "app_Legacy-Name"])

        with self.assertLogs("sayedstack-db-backup", "WARNING") as logs:
            self.run_backup(runner)

        self.assertIn("app_Legacy-Name", "\n".join(logs.output))

    def test_no_app_databases_is_success(self):
        runner = FakeRunner(databases=[])

        self.assertTrue(self.run_backup(runner))

        self.assertEqual(runner.uploaded_keys("r2:sayedstack-backups"), [])
        self.assertTrue((self.state_dir / "last-success").exists())

    def test_heartbeat_written_world_readable_on_success(self):
        self.run_backup(FakeRunner())

        heartbeat = self.state_dir / "last-success"
        self.assertEqual(heartbeat.read_text().strip(), "2026-12-05T02:15:00+00:00")
        self.assertEqual(heartbeat.stat().st_mode & 0o777, 0o644)

    def test_workdir_is_empty_after_run(self):
        runner = FakeRunner(databases=["app_auth", "app_content"])
        runner.failing_verifies.add("app_content")

        with self.assertLogs("sayedstack-db-backup", "ERROR"):
            self.run_backup(runner)

        self.assertEqual(list(self.workdir.iterdir()), [])

    def test_requires_exactly_one_postgres_container(self):
        for containers in ([], ["pg1", "pg2"]):
            with (
                self.subTest(containers=containers),
                self.assertRaisesRegex(tool.BackupError, "PostgreSQL container"),
            ):
                self.run_backup(FakeRunner(containers=containers))


class CheckFreshnessTests(TemporaryDirs):
    def setUp(self):
        super().setUp()
        self.messages = []
        self.config = tool.CheckConfig.from_env(
            {
                "BACKUP_STATE_DIR": str(self.state_dir),
                "BACKUP_CHECK_STATE_DIR": str(self.check_state_dir),
            }
        )

    def succeed_at(self, when):
        tool.write_heartbeat(self.state_dir, when)

    def check(self, now):
        tool.check_freshness(self.config, now, self.messages.append)

    def test_check_config_defaults(self):
        self.assertEqual(self.config.max_age_hours, 26)
        self.assertEqual(
            self.config.notify_command, Path("/usr/local/bin/sayedstack-notify")
        )

    def test_fresh_backup_sends_nothing(self):
        self.succeed_at(SATURDAY)

        self.check(SATURDAY + timedelta(hours=25))

        self.assertEqual(self.messages, [])

    def test_stale_backup_alerts_once(self):
        self.succeed_at(SATURDAY)

        self.check(SATURDAY + timedelta(hours=27))
        self.check(SATURDAY + timedelta(hours=28))

        self.assertEqual(len(self.messages), 1)
        self.assertIn("27 hours", self.messages[0])
        self.assertIn("2026-12-05T02:15:00+00:00", self.messages[0])

    def test_stale_backup_realerts_after_a_day(self):
        self.succeed_at(SATURDAY)

        self.check(SATURDAY + timedelta(hours=27))
        self.check(SATURDAY + timedelta(hours=27 + 24))

        self.assertEqual(len(self.messages), 2)

    def test_missing_heartbeat_alerts_never_succeeded(self):
        self.check(SATURDAY)

        self.assertEqual(len(self.messages), 1)
        self.assertIn("never", self.messages[0])

    def test_unreadable_heartbeat_counts_as_missing(self):
        for content in ("", "garbage", "2026-12-05T02:15:00"):
            with self.subTest(content=content):
                self.messages.clear()
                (self.check_state_dir / "alerted").unlink(missing_ok=True)
                (self.state_dir / "last-success").write_text(content)

                with self.assertLogs("sayedstack-db-backup", "WARNING"):
                    self.check(SATURDAY)

                self.assertEqual(len(self.messages), 1)

    def test_unreadable_alert_state_alerts_again(self):
        (self.check_state_dir / "alerted").write_text("garbage")

        with self.assertLogs("sayedstack-db-backup", "WARNING"):
            self.check(SATURDAY)

        self.assertEqual(len(self.messages), 1)

    def test_recovery_is_announced_once(self):
        self.succeed_at(SATURDAY)
        self.check(SATURDAY + timedelta(hours=27))
        self.succeed_at(SATURDAY + timedelta(hours=28))

        self.check(SATURDAY + timedelta(hours=29))
        self.check(SATURDAY + timedelta(hours=30))

        self.assertEqual(len(self.messages), 2)
        self.assertIn("succeeding again", self.messages[1])


class RestoreTests(TemporaryDirs):
    DESTINATION = "r2:sayedstack-backups"

    def setUp(self):
        super().setUp()
        self.runner = FakeRunner(databases=["app_auth"])
        self.config = backup_config(self.state_dir)
        for key in (
            "daily/app_auth/20261204T021500Z.dump.age",
            "daily/app_auth/20261205T021500Z.dump.age",
            "daily/app_content/20261206T021500Z.dump.age",
        ):
            self.runner.remote[f"{self.DESTINATION}/{key}"] = HEADER + key.encode()

    def restore(self, database="app_auth", **options):
        options.setdefault("free_bytes", lambda path: 10**12)
        return tool.restore_check(
            self.config, self.runner, database, IDENTITY, self.workdir, **options
        )

    def test_restore_uses_newest_daily_object(self):
        report = self.restore()

        self.assertIn("daily/app_auth/20261205T021500Z.dump.age", report[0])
        self.assertEqual(self.runner.restored, ["rc_app_auth"])

    def test_restore_uses_requested_object(self):
        key = "daily/app_auth/20261204T021500Z.dump.age"

        report = self.restore(key=key)

        self.assertIn(key, report[0])

    def test_scratch_name_never_matches_app_prefix(self):
        name = tool.scratch_name("app_auth")

        self.assertEqual(name, "rc_app_auth")
        self.assertFalse(name.startswith("app_"))

    def test_scratch_name_fits_the_longest_provisioned_database(self):
        # make provision-app allows database names up to 56 characters.
        longest = "app_" + "x" * 52
        self.assertLessEqual(len(tool.scratch_name(longest)), 63)

    def test_restore_drops_scratch_database_unless_kept(self):
        self.restore()
        self.assertEqual(
            self.runner.statements[-1],
            'DROP DATABASE IF EXISTS "rc_app_auth" WITH (FORCE)',
        )

        self.runner.statements.clear()
        self.restore(keep=True)
        self.assertEqual(self.runner.statements[-1], 'CREATE DATABASE "rc_app_auth"')

    def test_identity_file_is_private_and_removed(self):
        self.restore()

        self.assertEqual(self.runner.identity_seen, (IDENTITY, 0o600))
        self.assertEqual(list(self.workdir.iterdir()), [])

    def test_restore_rejects_invalid_database_name(self):
        for database in ("postgres", 'app_x"; DROP', "rc_app_auth"):
            with (
                self.subTest(database=database),
                self.assertRaises(tool.BackupError),
            ):
                self.restore(database=database)
        self.assertEqual(self.runner.commands, [])

    def test_restore_fails_when_no_tables_restored(self):
        self.runner.tables = {"app_auth": 3, "rc_app_auth": 0}

        with self.assertRaisesRegex(tool.BackupError, "no tables"):
            self.restore()

        self.assertIn(
            'DROP DATABASE IF EXISTS "rc_app_auth" WITH (FORCE)',
            self.runner.statements[-1],
        )

    def test_restore_as_owner_hands_every_object_to_that_role(self):
        self.restore(keep=True, owner="app_auth_user")

        self.assertIn(
            'CREATE DATABASE "rc_app_auth" OWNER "app_auth_user"',
            self.runner.statements,
        )
        (restore,) = [
            c for c in self.runner.commands if "--dbname" in c and "pg_restore" in c
        ]
        self.assertIn("--role=app_auth_user", restore)

    def test_restore_rejects_invalid_owner(self):
        with self.assertRaises(tool.BackupError):
            self.restore(owner='x"; DROP')
        self.assertEqual(self.runner.commands, [])

    def test_restore_works_when_the_live_database_is_gone(self):
        self.runner.databases = []

        report = self.restore(keep=True, owner="app_auth_user")

        self.assertEqual(self.runner.restored, ["rc_app_auth"])
        self.assertIn("app_auth does not exist", report[1])

    def test_restore_refuses_to_fill_the_disk(self):
        self.runner.sizes = {"app_auth": 8 * 2**30}

        with self.assertRaisesRegex(tool.BackupError, "Not enough free disk space"):
            self.restore(free_bytes=lambda path: 4 * 2**30)

        self.assertEqual(self.runner.restored, [])
        self.assertEqual(list(self.workdir.iterdir()), [])

    def test_restore_sessions_are_tagged_apart_from_backups(self):
        self.restore()

        self.assertEqual(
            set(self.runner.app_names), {"PGAPPNAME=sayedstack-db-restore"}
        )

    def test_restore_reports_missing_backups(self):
        with self.assertRaisesRegex(tool.BackupError, "No daily backups"):
            self.restore(database="app_missing")


class StorageTests(unittest.TestCase):
    def test_missing_prefix_lists_as_empty(self):
        # rclone exits 3 ("directory not found") for a prefix nothing was
        # written to yet on backends with real directories.
        class MissingDirectory:
            def run(self, args, **kwargs):
                raise tool.CommandError(args, 3, "directory not found")

        self.assertEqual(tool.Storage(MissingDirectory(), "/b").list("weekly/x/"), [])

    def test_other_listing_errors_still_fail(self):
        class Denied:
            def run(self, args, **kwargs):
                raise tool.CommandError(args, 1, "AccessDenied")

        with self.assertRaisesRegex(tool.BackupError, "AccessDenied"):
            tool.Storage(Denied(), "r2:b").list("weekly/x/")


class RunnerTests(unittest.TestCase):
    def test_missing_program_is_a_backup_error(self):
        # A missing age or rclone must reach the alert as one clear line, not
        # as a traceback.
        with self.assertRaisesRegex(tool.BackupError, "sayedstack-no-such-tool"):
            tool.Runner().run(["sayedstack-no-such-tool", "--version"])


SLOW_DOCKER = """#!/usr/bin/env bash
case "$*" in
  ps*) echo pg1 ;;
  *pg_dump*) touch "$MARKER"; sleep 30 ;;
  *pg_database_size*) echo 1 ;;
  *pg_terminate_backend*) ;;
  *psql*) echo app_slow ;;
esac
"""


class SignalTests(unittest.TestCase):
    def test_sigterm_mid_dump_cleans_up_and_exits(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "bin").mkdir()
            (root / "tmp").mkdir()
            docker = root / "bin" / "docker"
            docker.write_text(SLOW_DOCKER)
            docker.chmod(0o755)
            rclone = root / "bin" / "rclone"
            rclone.write_text("#!/bin/sh\n")
            rclone.chmod(0o755)
            marker = root / "dumping"
            env = {
                "PATH": f"{root / 'bin'}:/usr/bin:/bin",
                "TMPDIR": str(root / "tmp"),
                "MARKER": str(marker),
                "BACKUP_DESTINATION": str(root / "bucket"),
                "BACKUP_AGE_RECIPIENT": RECIPIENT,
                "BACKUP_PG_USER": "platform_admin",
                "BACKUP_STATE_DIR": str(root / "state"),
            }
            process = subprocess.Popen(
                [sys.executable, str(TOOL_PATH), "run"],
                env=env,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            )
            for _ in range(100):
                if marker.exists():
                    break
                time.sleep(0.1)
            self.assertTrue(marker.exists(), "the tool never reached pg_dump")

            process.send_signal(signal.SIGTERM)
            _, stderr = process.communicate(timeout=20)

            self.assertEqual(process.returncode, 143, stderr.decode())
            self.assertEqual(list((root / "tmp").iterdir()), [])
            self.assertFalse((root / "state" / "last-success").exists())


class MainTests(unittest.TestCase):
    def setUp(self):
        self.env = {
            "BACKUP_DESTINATION": "r2:sayedstack-backups",
            "BACKUP_AGE_RECIPIENT": RECIPIENT,
            "BACKUP_PG_USER": "platform_admin",
        }

    def test_main_rejects_identity_that_is_not_an_age_key(self):
        with self.assertLogs("sayedstack-db-backup", "ERROR") as logs:
            status = tool.main(
                ["restore", "--database", "app_auth"],
                env=self.env,
                stdin=io.StringIO("age1notasecret\n"),
            )

        self.assertEqual(status, 1)
        self.assertIn("AGE-SECRET-KEY-1", "\n".join(logs.output))

    def test_main_reports_configuration_errors(self):
        with self.assertLogs("sayedstack-db-backup", "ERROR") as logs:
            status = tool.main(["run"], env={})

        self.assertEqual(status, 1)
        self.assertIn("BACKUP_DESTINATION", "\n".join(logs.output))


if __name__ == "__main__":
    unittest.main()
