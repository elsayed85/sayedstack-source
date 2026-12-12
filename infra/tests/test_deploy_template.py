"""The app template's deployment files, run against fakes.

- `remote-deploy.sh` must retry an image pull that drops: a ghcr.io download over the VPS's IPv6 path was
  reset mid-transfer and failed a deploy. Docker keeps finished layers, so another pull continues.
- Push deploys are switched by `DEPLOY_ENABLED`. A job-level `if:` is evaluated before the job's
  environment is attached, so that variable must live at repository level (environment variables are
  invisible there, and pushes silently skipped the deploy job).
"""

import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from sayedstack_ctl.github import GitHub

TEMPLATE = Path(__file__).resolve().parents[1] / "templates" / "app"
BASH = shutil.which("bash") or "/bin/bash"

FAKE_DOCKER = """#!/usr/bin/env bash
echo "$*" >> "$FAKE_LOG"
case "$*" in
  *" pull"*)
    count=$(cat "$FAKE_STATE" 2>/dev/null || echo 0)
    echo $((count + 1)) > "$FAKE_STATE"
    if [ "$count" -lt "$FAIL_PULLS" ]; then
      echo "failed to copy: read: connection reset by peer" >&2
      exit 1
    fi ;;
  *"config --services"*) echo api ;;
esac
exit 0
"""


def run_deploy(root: Path, fail_pulls: int):
    app = root / "app"
    app.mkdir()
    (app / "compose.yml.next").write_text("services: {}\n")
    (app / ".image.env.next").write_text("IMAGE_TAG=sha-new\n")
    bin_dir = root / "bin"
    bin_dir.mkdir()
    for name, body in {
        "docker": FAKE_DOCKER,
        "curl": "#!/usr/bin/env bash\nexit 0\n",
        "sleep": '#!/usr/bin/env bash\necho "sleep $1" >> "$FAKE_LOG"\n',
    }.items():
        tool = bin_dir / name
        tool.write_text(body)
        tool.chmod(0o755)
    log = root / "calls.log"
    env = {
        **os.environ,
        "PATH": f"{bin_dir}:{os.environ['PATH']}",
        "APP_DIR": str(app),
        "PUBLIC_HEALTH_URL": "https://demo.example.test/health",
        "FAKE_LOG": str(log),
        "FAKE_STATE": str(root / "pulls"),
        "FAIL_PULLS": str(fail_pulls),
    }
    result = subprocess.run(
        [BASH, str(TEMPLATE / "remote-deploy.sh")],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    calls = log.read_text().splitlines() if log.exists() else []
    return result, calls


class RemoteDeployTests(unittest.TestCase):
    def test_a_dropped_pull_is_retried_and_the_deploy_succeeds(self):
        with tempfile.TemporaryDirectory() as temporary:
            result, calls = run_deploy(Path(temporary), fail_pulls=2)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Deployment healthy", result.stdout)
        self.assertEqual(sum(" pull" in c for c in calls), 3)
        self.assertEqual(
            [c for c in calls if c.startswith("sleep")], ["sleep 5", "sleep 10"]
        )
        self.assertTrue(any(" up -d" in c for c in calls))

    def test_a_pull_that_keeps_failing_names_the_step_and_starts_nothing(self):
        with tempfile.TemporaryDirectory() as temporary:
            result, calls = run_deploy(Path(temporary), fail_pulls=99)
        self.assertEqual(result.returncode, 1)
        self.assertIn("Pulling the new image failed after 4 attempts", result.stderr)
        self.assertEqual(sum(" pull" in c for c in calls), 4)
        self.assertFalse(any(" up -d" in c for c in calls))


class DeployEnabledTests(unittest.TestCase):
    def test_switch_is_a_repository_variable(self):
        commands = []

        class FakeRunner:
            dry_run = False

            def run(self, command, **kwargs):
                commands.append(command)

        project = SimpleNamespace(repository="elsayed85/demo-agent")
        GitHub(runtime=None, runner=FakeRunner()).set_deploy_enabled(project, True)
        self.assertEqual(
            commands,
            [
                [
                    "gh",
                    "variable",
                    "set",
                    "DEPLOY_ENABLED",
                    "--repo",
                    "elsayed85/demo-agent",
                    "--body",
                    "true",
                ]
            ],
        )

    def test_workflow_reads_it_in_the_job_condition(self):
        workflow = (TEMPLATE / "deploy.yml").read_text()
        self.assertIn("vars.DEPLOY_ENABLED == 'true'", workflow)
