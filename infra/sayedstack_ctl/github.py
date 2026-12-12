from __future__ import annotations

from pathlib import Path

from .models import Project
from .runtime import CommandError, Runner, Runtime


class GitHub:
    def __init__(self, runtime: Runtime, runner: Runner) -> None:
        self.runtime = runtime
        self.runner = runner

    def repository_exists(self, repository: str) -> bool:
        read_runner = Runner() if self.runner.dry_run else self.runner
        result = read_runner.run(
            ["gh", "repo", "view", repository, "--json", "nameWithOwner"],
            capture=True,
            check=False,
        )
        return result.returncode == 0

    def initialize_repository(
        self, project: Project, target: Path, private: bool
    ) -> None:
        if self.repository_exists(project.repository):
            raise CommandError(
                f"GitHub repository already exists; register it instead: {project.repository}"
            )
        if (target / ".git").exists():
            raise CommandError(
                "generated target already contains a Git repository; register it instead"
            )
        self.runner.run(["git", "init", "-b", project.branch], cwd=target)
        self.runner.run(["git", "add", "."], cwd=target)
        self.runner.run(
            ["git", "commit", "-m", "Create SayedStack application"], cwd=target
        )
        visibility = "--private" if private else "--public"
        self.runner.run(
            [
                "gh",
                "repo",
                "create",
                project.repository,
                visibility,
                "--source",
                str(target),
                "--remote",
                "origin",
                "--push",
            ]
        )

    def configure_deployment(self, project: Project) -> None:
        server = self.runtime.server
        if not server.private_key.is_file():
            raise CommandError(f"SSH private key does not exist: {server.private_key}")
        read_runner = Runner() if self.runner.dry_run else self.runner
        known_hosts = read_runner.run(
            [
                "ssh-keygen",
                "-F",
                server.host,
                "-f",
                str(Path.home() / ".ssh/known_hosts"),
            ],
            capture=True,
        ).stdout
        host_key = "\n".join(
            line
            for line in known_hosts.splitlines()
            if line and not line.startswith("#")
        )
        if not host_key:
            raise CommandError(
                "verified server host key is missing from ~/.ssh/known_hosts"
            )

        self.runner.run(
            [
                "gh",
                "api",
                "--method",
                "PUT",
                f"repos/{project.repository}/environments/production",
            ]
        )
        self._set_secret(project, "SERVER_HOST", server.host)
        self._set_secret(project, "SERVER_USER", server.user)
        self._set_secret(
            project, "SERVER_SSH_KEY", server.private_key.read_text(encoding="utf-8")
        )
        self._set_secret(project, "SERVER_HOST_KEY", host_key)
        self.set_deploy_enabled(project, True)

    def set_deploy_enabled(self, project: Project, enabled: bool) -> None:
        self.runner.run(
            [
                "gh",
                "variable",
                "set",
                "DEPLOY_ENABLED",
                "--repo",
                project.repository,
                "--body",
                "true" if enabled else "false",
            ]
        )

    def _set_secret(self, project: Project, name: str, value: str) -> None:
        self.runner.run(
            [
                "gh",
                "secret",
                "set",
                name,
                "--env",
                "production",
                "--repo",
                project.repository,
            ],
            input_text=value,
        )

    def deploy(self, project: Project) -> None:
        self.runner.run(
            [
                "gh",
                "workflow",
                "run",
                project.workflow,
                "--repo",
                project.repository,
                "--ref",
                project.branch,
            ]
        )
        print(f"Deployment requested: https://github.com/{project.repository}/actions")

    def repository_status(self, project: Project) -> None:
        self.runner.run(
            [
                "gh",
                "run",
                "list",
                "--repo",
                project.repository,
                "--workflow",
                project.workflow,
                "--limit",
                "5",
            ]
        )
