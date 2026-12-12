from __future__ import annotations

import json
import re
import shlex
import subprocess
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

from .models import Project, ProjectError


class CommandError(RuntimeError):
    """Raised when an external command fails."""


class Runner:
    def __init__(self, dry_run: bool = False) -> None:
        self.dry_run = dry_run

    def run(
        self,
        arguments: Sequence[str],
        *,
        cwd: Path | None = None,
        input_text: str | None = None,
        capture: bool = False,
        check: bool = True,
    ) -> subprocess.CompletedProcess:
        command = [str(argument) for argument in arguments]
        if self.dry_run:
            location = f" (in {cwd})" if cwd else ""
            print(f"+ {shlex.join(command)}{location}")
            return subprocess.CompletedProcess(command, 0, stdout="", stderr="")
        try:
            return subprocess.run(
                command,
                cwd=str(cwd) if cwd else None,
                input=input_text,
                text=True,
                capture_output=capture,
                check=check,
            )
        except (OSError, subprocess.CalledProcessError) as exc:
            if isinstance(exc, subprocess.CalledProcessError):
                detail = (exc.stderr or exc.stdout or "").strip()
                suffix = f": {detail}" if detail else ""
                raise CommandError(
                    f"command failed: {shlex.join(command)}{suffix}"
                ) from exc
            raise CommandError(f"cannot run {command[0]}: {exc}") from exc


@dataclass(frozen=True)
class Server:
    host: str
    user: str
    private_key: Path
    platform_root: str

    @property
    def destination(self) -> str:
        return f"{self.user}@{self.host}"


class Runtime:
    def __init__(self, repository_root: Path, runner: Runner) -> None:
        self.repository_root = repository_root.resolve()
        self.runner = runner
        self._server: Server | None = None

    @property
    def server(self) -> Server:
        if self._server is None:
            inventory = self.repository_root / ".venv/bin/ansible-inventory"
            if not inventory.is_file():
                raise CommandError(
                    "missing Ansible environment; run make install-tools"
                )
            inventory_runner = Runner() if self.runner.dry_run else self.runner
            result = inventory_runner.run(
                [
                    str(inventory),
                    "-i",
                    str(self.repository_root / "ansible/inventory/hosts.yml"),
                    "--host",
                    "production",
                ],
                capture=True,
            )
            try:
                data = json.loads(result.stdout)
                self._server = Server(
                    host=str(data["ansible_host"]),
                    user=str(data.get("ansible_user", "deploy")),
                    private_key=Path(data["ansible_ssh_private_key_file"]).expanduser(),
                    platform_root=str(data.get("platform_root", "/opt/sayedstack")),
                )
                if not re.fullmatch(r"/[A-Za-z0-9._/-]+", self._server.platform_root):
                    raise ValueError("unsafe platform_root")
            except (KeyError, TypeError, ValueError, json.JSONDecodeError) as exc:
                raise CommandError(
                    "production inventory is missing SSH connection data"
                ) from exc
        return self._server

    def ssh_arguments(self, *, tty: bool = False) -> list[str]:
        arguments = [
            "ssh",
            "-i",
            str(self.server.private_key),
            "-o",
            "BatchMode=yes",
        ]
        if tty:
            arguments.append("-t")
        arguments.append(self.server.destination)
        return arguments

    def ssh(
        self,
        command: str,
        *,
        tty: bool = False,
        input_text: str | None = None,
        capture: bool = False,
    ) -> subprocess.CompletedProcess:
        return self.runner.run(
            [*self.ssh_arguments(tty=tty), command],
            input_text=input_text,
            capture=capture,
        )

    def app_directory(self, project: Project) -> str:
        return f"{self.server.platform_root.rstrip('/')}/apps/{project.name}"

    @staticmethod
    def compose_command(app_directory: str, arguments: Sequence[str]) -> str:
        directory = shlex.quote(app_directory)
        compose = "docker compose --env-file .image.env -f compose.yml"
        return f"cd {directory} && {compose} {shlex.join(list(arguments))}"

    def compose(
        self,
        project: Project,
        arguments: Sequence[str],
        *,
        tty: bool = False,
        capture: bool = False,
    ) -> subprocess.CompletedProcess:
        return self.ssh(
            self.compose_command(self.app_directory(project), arguments),
            tty=tty,
            capture=capture,
        )

    def status(self, project: Project) -> None:
        self.compose(project, ["ps"])

    def ensure_app_directory(self, project: Project) -> None:
        directory = shlex.quote(self.app_directory(project))
        self.ssh(
            f"install -d -m 0750 {directory} && "
            f"touch {directory}/.env && chmod 0600 {directory}/.env"
        )

    def logs(self, project: Project, tail: int, follow: bool) -> None:
        arguments = ["logs", f"--tail={tail}"]
        if follow:
            arguments.append("--follow")
        self.compose(project, arguments, tty=follow)

    def start(self, project: Project) -> None:
        self.compose(project, ["start"])

    def stop(self, project: Project) -> None:
        self.compose(project, ["stop"])

    def restart(self, project: Project) -> None:
        self.compose(project, ["restart"])

    def exec(self, project: Project, service: str, arguments: Sequence[str]) -> None:
        if not arguments:
            raise ProjectError("exec requires a command after --")
        self.compose(project, ["exec", service, *arguments], tty=True)

    def rollback(self, project: Project) -> None:
        script = self.rollback_script(project, self.app_directory(project))
        self.runner.run([*self.ssh_arguments(), "bash -s"], input_text=script)

    @staticmethod
    def rollback_script(project: Project, app_directory: str) -> str:
        directory = shlex.quote(app_directory)
        health_url = shlex.quote(project.health_url)
        return f"""#!/usr/bin/env bash
set -Eeuo pipefail
cd {directory}
test -s compose.previous.yml
test -s .image.env.previous
umask 077
cp -p compose.yml compose.rollback-current.yml
cp -p .image.env .image.env.rollback-current
restore_current() {{
  cp -p compose.rollback-current.yml compose.yml
  cp -p .image.env.rollback-current .image.env
  docker compose --env-file .image.env -f compose.yml up -d --remove-orphans || true
}}
trap restore_current ERR
cp -p compose.previous.yml compose.yml
cp -p .image.env.previous .image.env
docker compose --env-file .image.env -f compose.yml pull
docker compose --env-file .image.env -f compose.yml up -d --remove-orphans --wait --wait-timeout 120
healthy=false
for attempt in {{1..12}}; do
  if curl --fail --silent --show-error --max-time 10 {health_url} >/dev/null; then
    healthy=true
    break
  fi
  sleep 5
done
[[ "$healthy" == true ]]
trap - ERR
mv compose.rollback-current.yml compose.previous.yml
mv .image.env.rollback-current .image.env.previous
printf 'Rollback healthy: %s\n' {health_url}
"""

    def archive_runtime(self, project: Project) -> None:
        self.stop(project)

    def destroy_runtime(self, project: Project) -> None:
        directory = shlex.quote(self.app_directory(project))
        archive_root = f"{self.server.platform_root.rstrip('/')}/archive"
        script = f"""#!/usr/bin/env bash
set -Eeuo pipefail
app_dir={directory}
test -d "$app_dir"
cd "$app_dir"
if [[ -s compose.yml && -s .image.env ]]; then
  docker compose --env-file .image.env -f compose.yml down --remove-orphans
fi
install -d -m 0750 {archive_root}
stamp=$(date -u +%Y%m%dT%H%M%SZ)
destination={archive_root}/{project.name}-$stamp
mv "$app_dir" "$destination"
printf 'Runtime archived at %s\n' "$destination"
"""
        self.runner.run([*self.ssh_arguments(), "bash -s"], input_text=script)

    def restore_runtime(self, project: Project) -> None:
        app_directory = self.app_directory(project)
        archive_root = f"{self.server.platform_root.rstrip('/')}/archive"
        app_directory_quoted = shlex.quote(app_directory)
        archive_root_quoted = shlex.quote(archive_root)
        health_url = shlex.quote(project.health_url)
        script = f"""#!/usr/bin/env bash
set -Eeuo pipefail
archive_root={archive_root_quoted}
app_dir={app_directory_quoted}
test ! -e "$app_dir"
shopt -s nullglob
candidates=("$archive_root"/{project.name}-*)
((${{#candidates[@]}} > 0))
source_dir=$(printf '%s\n' "${{candidates[@]}}" | sort | tail -n 1)
mv "$source_dir" "$app_dir"
restore_archive() {{
  if [[ -d "$app_dir" ]]; then
    if [[ -s "$app_dir/compose.yml" && -s "$app_dir/.image.env" ]]; then
      cd "$app_dir"
      docker compose --env-file .image.env -f compose.yml down --remove-orphans || true
    fi
    cd /
    mv "$app_dir" "$source_dir"
  fi
}}
trap restore_archive ERR
cd "$app_dir"
docker compose --env-file .image.env -f compose.yml up -d --remove-orphans --wait --wait-timeout 120
healthy=false
for attempt in {{1..12}}; do
  if curl --fail --silent --show-error --max-time 10 {health_url} >/dev/null; then
    healthy=true
    break
  fi
  sleep 5
done
[[ "$healthy" == true ]]
trap - ERR
printf 'Runtime restored from %s\n' "$source_dir"
"""
        self.runner.run([*self.ssh_arguments(), "bash -s"], input_text=script)

    def secret_keys(self, project: Project) -> None:
        directory = shlex.quote(self.app_directory(project))
        command = (
            f"cd {directory} && test -f .env && "
            "sed -n 's/^\\([A-Za-z_][A-Za-z0-9_]*\\)=.*/\\1/p' .env | sort -u"
        )
        self.ssh(command)

    def set_secret(self, project: Project, key: str, value: str) -> None:
        if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", key):
            raise ProjectError("secret key must use letters, numbers, and underscores")
        python = """import os, pathlib, sys, tempfile
path = pathlib.Path(sys.argv[1]) / '.env'
key = sys.argv[2]
value = sys.stdin.read()
if value.endswith('\\n'):
    value = value[:-1]
if '\\n' in value or '\\r' in value:
    raise SystemExit('multiline secret values are not supported')
lines = path.read_text().splitlines() if path.exists() else []
replacement = f'{key}={value}'
found = False
output = []
for line in lines:
    if line.startswith(key + '='):
        if not found:
            output.append(replacement)
            found = True
    else:
        output.append(line)
if not found:
    output.append(replacement)
path.parent.mkdir(parents=True, exist_ok=True)
fd, temporary = tempfile.mkstemp(dir=path.parent, prefix='.env.')
with os.fdopen(fd, 'w') as handle:
    handle.write('\\n'.join(output) + '\\n')
os.chmod(temporary, 0o600)
os.replace(temporary, path)
"""
        command = shlex.join(
            ["python3", "-c", python, self.app_directory(project), key]
        )
        self.ssh(command, input_text=value + "\n")
