"""deploy/remote-deploy.sh against a fake `docker`: image pulls that drop must be retried.

A registry download can be reset mid-transfer (seen on the VPS's IPv6 path to ghcr.io). Docker keeps the
layers it finished, so pulling again continues where it stopped.
"""

import os
import shutil
import subprocess
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[2] / "deploy" / "remote-deploy.sh"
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
  *"config --services"*) echo content ;;
esac
exit 0
"""


def run_deploy(tmp_path: Path, *, fail_pulls: int) -> tuple[subprocess.CompletedProcess[str], list[str]]:
    app = tmp_path / "app"
    app.mkdir()
    (app / "compose.yml.next").write_text("services: {}\n")
    (app / ".image.env.next").write_text("IMAGE_TAG=sha-new\n")
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    for name, body in {
        "docker": FAKE_DOCKER,
        "curl": "#!/usr/bin/env bash\nexit 0\n",
        "sleep": '#!/usr/bin/env bash\necho "sleep $1" >> "$FAKE_LOG"\n',
    }.items():
        tool = bin_dir / name
        tool.write_text(body)
        tool.chmod(0o755)
    log = tmp_path / "calls.log"
    env = {
        **os.environ,
        "PATH": f"{bin_dir}:{os.environ['PATH']}",
        "APP_DIR": str(app),
        "FAKE_LOG": str(log),
        "FAKE_STATE": str(tmp_path / "pulls"),
        "FAIL_PULLS": str(fail_pulls),
    }
    command = [BASH, str(SCRIPT)]  # fixed paths, no outside input
    result = subprocess.run(command, env=env, capture_output=True, text=True, check=False)  # noqa: S603
    calls = log.read_text().splitlines() if log.exists() else []
    return result, calls


def test_a_dropped_pull_is_retried_and_the_deploy_succeeds(tmp_path: Path) -> None:
    result, calls = run_deploy(tmp_path, fail_pulls=2)
    assert result.returncode == 0, result.stderr
    assert "Deployment healthy" in result.stdout
    assert sum(" pull" in c for c in calls) == 3
    assert [c for c in calls if c.startswith("sleep")] == ["sleep 5", "sleep 10"]
    assert any(" up -d" in c for c in calls)


def test_a_pull_that_keeps_failing_names_the_step_and_starts_nothing(tmp_path: Path) -> None:
    result, calls = run_deploy(tmp_path, fail_pulls=99)
    assert result.returncode == 1
    assert "Pulling the new image failed after 4 attempts" in result.stderr
    assert sum(" pull" in c for c in calls) == 4
    assert not any(" up -d" in c for c in calls)
