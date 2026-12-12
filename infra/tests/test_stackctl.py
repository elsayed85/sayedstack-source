import socket
import tempfile
import unittest
import urllib.error
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from sayedstack_ctl.cli import build_parser, doctor, require_confirmation
from sayedstack_ctl.models import Project, ProjectError, Resources
from sayedstack_ctl.registry import Registry
from sayedstack_ctl.runtime import CommandError, Runtime


def project(**overrides):
    values = {
        "name": "demo-agent",
        "repository": "elsayed85/demo-agent",
        "domain": "demo-agent.sayedstack.com",
        "service": "api",
        "internal_port": 8000,
        "local_path": "../demo-agent",
        "compose_project": "demo-agent",
        "resources": Resources(memory="512M", cpus="0.50"),
    }
    values.update(overrides)
    return Project(**values)


class ProjectTests(unittest.TestCase):
    def test_manifest_round_trip(self):
        original = project(redis=True)
        loaded = Project.from_dict(original.to_dict())
        self.assertEqual(original, loaded)
        self.assertEqual(loaded.health_url, "https://demo-agent.sayedstack.com/health")

    def test_rejects_unsafe_project_name(self):
        with self.assertRaises(ProjectError):
            project(name="../../root")

    def test_rejects_unsafe_health_path(self):
        with self.assertRaises(ProjectError):
            project(health_path="https://evil.example")

    def test_rejects_string_boolean(self):
        manifest = project().to_dict()
        manifest["database"] = "false"
        with self.assertRaises(ProjectError):
            Project.from_dict(manifest)


class RegistryTests(unittest.TestCase):
    def test_save_load_and_archive(self):
        with tempfile.TemporaryDirectory() as temporary:
            registry = Registry(Path(temporary))
            original = project()
            registry.save(original)
            self.assertEqual(registry.load(original.name), original)

            archived_path = registry.archive_manifest(original, "destroyed")
            self.assertTrue(archived_path.is_file())
            self.assertFalse(registry.manifest_path(original.name).exists())
            self.assertEqual(
                registry.load(original.name, include_archived=True).lifecycle,
                "destroyed",
            )
            registry.restore_manifest(
                registry.load(original.name, include_archived=True)
            )
            self.assertEqual(registry.load(original.name).lifecycle, "active")
            self.assertFalse(archived_path.exists())

    def test_refuses_accidental_overwrite(self):
        with tempfile.TemporaryDirectory() as temporary:
            registry = Registry(Path(temporary))
            registry.save(project())
            with self.assertRaises(ProjectError):
                registry.save(project())


class RuntimeTests(unittest.TestCase):
    def test_compose_command_quotes_arguments(self):
        command = Runtime.compose_command(
            "/opt/sayedstack/apps/demo-agent", ["logs", "$(touch /tmp/nope)"]
        )
        self.assertIn("'$(touch /tmp/nope)'", command)

    def test_rollback_is_reversible_and_checks_health(self):
        script = Runtime.rollback_script(project(), "/opt/sayedstack/apps/demo-agent")
        self.assertIn("compose.previous.yml", script)
        self.assertIn(".image.env.previous", script)
        self.assertIn("restore_current", script)
        self.assertIn("https://demo-agent.sayedstack.com/health", script)
        self.assertNotIn("down --volumes", script)


class DoctorTests(unittest.TestCase):
    def test_missing_dns_record_names_the_record_to_add(self):
        class Completed:
            returncode = 0
            stdout = "api running"

        class FakeRunner:
            def run(self, *args, **kwargs):
                return Completed()

        class FakeRuntime:
            server = SimpleNamespace(host="203.0.113.7")

            def compose(self, *args, **kwargs):
                return Completed()

        output = StringIO()
        with (
            mock.patch("sayedstack_ctl.cli.project_definition_checks", return_value=[]),
            mock.patch("socket.getaddrinfo", side_effect=socket.gaierror),
            mock.patch(
                "urllib.request.urlopen", side_effect=urllib.error.URLError("x")
            ),
            redirect_stdout(output),
            self.assertRaises(CommandError),
        ):
            doctor(project(), Path("."), FakeRunner(), FakeRuntime())

        self.assertIn(
            "add a DNS record in Cloudflare: A demo-agent.sayedstack.com → 203.0.113.7 (DNS only)",
            output.getvalue(),
        )


class CliTests(unittest.TestCase):
    def test_destroy_requires_confirmation_argument(self):
        parser = build_parser()
        with redirect_stderr(StringIO()), self.assertRaises(SystemExit):
            parser.parse_args(["destroy", "demo-agent"])

    def test_confirmation_must_match_exactly(self):
        with self.assertRaises(ProjectError):
            require_confirmation("demo-agent", "other")
        require_confirmation("demo-agent", "demo-agent")


if __name__ == "__main__":
    unittest.main()
