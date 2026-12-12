"""Back up a real PostgreSQL 17 database with real age and rclone, then restore it."""

import importlib.util
import os
import subprocess
import sys
import tempfile
import time
import unittest
import uuid
from pathlib import Path

from . import require_tools

REPO_ROOT = Path(__file__).resolve().parents[2]
TOOL = REPO_ROOT / "ansible/roles/database_backup/files/sayedstack_db_backup.py"
PROJECT = f"sayedstack-backup-it-{uuid.uuid4().hex[:8]}"
ADMIN = "platform_admin"


def load_tool():
    spec = importlib.util.spec_from_file_location("sayedstack_db_backup", TOOL)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def run(*args, **kwargs):
    return subprocess.run(args, check=True, capture_output=True, text=True, **kwargs)


def generate_identity(path):
    """Create a classic X25519 identity; age 1.3+ defaults to post-quantum keys."""
    help_text = subprocess.run(
        ["age-keygen", "--help"], capture_output=True, text=True, check=False
    )
    classic = ["-pq=false"] if "-pq" in help_text.stdout + help_text.stderr else []
    run("age-keygen", *classic, "-o", str(path))


@require_tools("docker", "age", "age-keygen", "rclone")
class BackupRoundTripTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.container = run(
            "docker",
            "run",
            "--detach",
            "--label",
            f"com.docker.compose.project={PROJECT}",
            "--label",
            "com.docker.compose.service=postgres",
            "--env",
            f"POSTGRES_USER={ADMIN}",
            "--env",
            "POSTGRES_PASSWORD=integration-only",
            "postgres:17-alpine",
        ).stdout.strip()
        cls.addClassCleanup(run, "docker", "rm", "--force", "--volumes", cls.container)
        cls.wait_for_postgres()
        cls.sql("postgres", "CREATE DATABASE app_demo")
        cls.sql("postgres", "CREATE DATABASE other_db")
        cls.sql(
            "app_demo",
            "CREATE TABLE notes (id serial PRIMARY KEY, body text NOT NULL);"
            "CREATE TABLE tags (name text PRIMARY KEY);"
            "INSERT INTO notes (body) VALUES ('one'), ('two'), ('three');",
        )

    @classmethod
    def wait_for_postgres(cls):
        # The image restarts the server after initialisation; TCP readiness on
        # 127.0.0.1 is only reported by the final server.
        for _ in range(60):
            ready = subprocess.run(
                ["docker", "exec", cls.container, "pg_isready", "-h", "127.0.0.1"],
                capture_output=True,
                check=False,
            )
            if ready.returncode == 0:
                return
            time.sleep(1)
        raise RuntimeError("PostgreSQL did not become ready")

    @classmethod
    def sql(cls, database, statement):
        return run(
            "docker",
            "exec",
            cls.container,
            "psql",
            "-U",
            ADMIN,
            "-d",
            database,
            "-v",
            "ON_ERROR_STOP=1",
            "-AtXc",
            statement,
        ).stdout.strip()

    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.bucket = self.root / "bucket"
        self.identity = self.root / "identity.txt"
        generate_identity(self.identity)
        recipient = run("age-keygen", "-y", str(self.identity)).stdout.strip()
        self.env = {
            **os.environ,
            "BACKUP_DESTINATION": str(self.bucket),
            "BACKUP_AGE_RECIPIENT": recipient,
            "BACKUP_PG_USER": ADMIN,
            "BACKUP_COMPOSE_PROJECT": PROJECT,
            "BACKUP_STATE_DIR": str(self.root / "state"),
            "RCLONE_CONFIG": str(self.root / "rclone.conf"),
        }

    def tool(self, *args, stdin=""):
        return subprocess.run(
            [sys.executable, str(TOOL), *args],
            env=self.env,
            input=stdin,
            capture_output=True,
            text=True,
            check=False,
        )

    def test_backup_and_restore_round_trip(self):
        backup = self.tool("run")
        self.assertEqual(backup.returncode, 0, backup.stderr)

        self.assertTrue((self.bucket / "last-success").is_file())
        objects = list((self.bucket / "daily" / "app_demo").glob("*.dump.age"))
        self.assertEqual(len(objects), 1)
        self.assertTrue(objects[0].read_bytes().startswith(b"age-encryption.org/v1\n"))
        self.assertFalse((self.bucket / "daily" / "other_db").exists())
        self.assertTrue((self.root / "state" / "last-success").is_file())

        restore = self.tool(
            "restore",
            "--database",
            "app_demo",
            "--keep",
            stdin=self.identity.read_text(),
        )
        self.assertEqual(restore.returncode, 0, restore.stderr)
        self.addCleanup(self.sql, "postgres", "DROP DATABASE IF EXISTS rc_app_demo")
        self.assertIn("Restored 2 tables into rc_app_demo", restore.stderr)
        self.assertEqual(self.sql("rc_app_demo", "SELECT count(*) FROM notes"), "3")

    def test_restore_as_owner_hands_objects_to_the_app_role(self):
        self.sql("postgres", "CREATE ROLE app_demo_user LOGIN")
        self.addCleanup(self.sql, "postgres", "DROP ROLE app_demo_user")
        self.assertEqual(self.tool("run").returncode, 0)

        restore = self.tool(
            "restore",
            "--database",
            "app_demo",
            "--keep",
            "--owner",
            "app_demo_user",
            stdin=self.identity.read_text(),
        )
        self.assertEqual(restore.returncode, 0, restore.stderr)
        self.addCleanup(self.sql, "postgres", "DROP DATABASE IF EXISTS rc_app_demo")

        owners = self.sql(
            "rc_app_demo",
            "SELECT string_agg(DISTINCT tableowner, ',') FROM pg_tables "
            "WHERE schemaname = 'public'",
        )
        self.assertEqual(owners, "app_demo_user")
        self.assertEqual(
            self.sql(
                "postgres",
                "SELECT pg_get_userbyid(datdba) FROM pg_database "
                "WHERE datname = 'rc_app_demo'",
            ),
            "app_demo_user",
        )

    def test_verify_rejects_a_truncated_dump(self):
        self.sql("postgres", "CREATE DATABASE app_large")
        self.addCleanup(self.sql, "postgres", "DROP DATABASE app_large")
        self.sql(
            "app_large",
            "CREATE TABLE blobs AS SELECT g AS id, md5(g::text) || repeat('x', 200)"
            " AS body FROM generate_series(1, 20000) AS g",
        )
        tool = load_tool()
        postgres = tool.Postgres(tool.Runner(), PROJECT, ADMIN)
        dump = self.root / "app_large.dump"
        postgres.dump("app_large", dump)
        postgres.verify_dump(dump)

        content = dump.read_bytes()
        dump.write_bytes(content[: len(content) // 2])

        with self.assertRaises(tool.CommandError):
            postgres.verify_dump(dump)

    def test_recovery_after_the_live_database_was_dropped(self):
        self.sql("postgres", "CREATE ROLE app_gone_user LOGIN")
        self.addCleanup(self.sql, "postgres", "DROP ROLE app_gone_user")
        self.sql("postgres", "CREATE DATABASE app_gone")
        self.sql("app_gone", "CREATE TABLE kept (id int); INSERT INTO kept VALUES (1)")
        self.assertEqual(self.tool("run").returncode, 0)
        self.sql("postgres", "DROP DATABASE app_gone")

        restore = self.tool(
            "restore",
            "--database",
            "app_gone",
            "--keep",
            "--owner",
            "app_gone_user",
            stdin=self.identity.read_text(),
        )
        self.addCleanup(self.sql, "postgres", "DROP DATABASE IF EXISTS rc_app_gone")

        self.assertEqual(restore.returncode, 0, restore.stderr)
        self.assertIn("app_gone does not exist on this server", restore.stderr)
        self.assertEqual(self.sql("rc_app_gone", "SELECT count(*) FROM kept"), "1")

    def test_restore_with_the_wrong_identity_fails_and_leaves_no_scratch(self):
        self.assertEqual(self.tool("run").returncode, 0)
        wrong = self.root / "wrong.txt"
        generate_identity(wrong)

        restore = self.tool(
            "restore", "--database", "app_demo", stdin=wrong.read_text()
        )

        self.assertEqual(restore.returncode, 1)
        self.assertIn("no identity matched", restore.stderr)
        self.assertEqual(
            self.sql(
                "postgres",
                "SELECT count(*) FROM pg_database " "WHERE datname = 'rc_app_demo'",
            ),
            "0",
        )


if __name__ == "__main__":
    unittest.main()
