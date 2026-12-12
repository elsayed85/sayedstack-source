from __future__ import annotations

import argparse
import getpass
import json
import os
import re
import socket
import sys
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from collections.abc import Sequence
from pathlib import Path

from .github import GitHub
from .models import SERVICE_PATTERN, Project, ProjectError, Resources
from .registry import Registry
from .runtime import CommandError, Runner, Runtime
from .settings import Settings


def repository_root() -> Path:
    return Path(__file__).resolve().parent.parent


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="stackctl",
        description="Create and operate SayedStack portfolio applications.",
    )
    parser.add_argument(
        "--dry-run", action="store_true", help="print mutations without running them"
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    list_parser = subparsers.add_parser("list", help="list registered projects")
    list_parser.add_argument(
        "--all", action="store_true", help="include destroyed projects"
    )
    list_parser.add_argument("--json", action="store_true", help="emit JSON")

    show_parser = subparsers.add_parser("show", help="show one project manifest")
    show_parser.add_argument("name")

    create = subparsers.add_parser("create", help="create and configure a new project")
    create.add_argument("name")
    create.add_argument("--target", type=Path)
    create.add_argument("--repository")
    create.add_argument("--domain")
    create.add_argument("--port", type=int)
    create.add_argument("--health-path")
    create.add_argument("--memory")
    create.add_argument("--cpus")
    create.add_argument("--private", action="store_true")
    create.add_argument("--no-database", action="store_true")
    create.add_argument("--redis", action="store_true")
    create.add_argument(
        "--local-only",
        action="store_true",
        help="generate files and registry entry without server or GitHub changes",
    )
    create.add_argument("--no-github", action="store_true")
    create.add_argument("--no-deploy", action="store_true")

    register = subparsers.add_parser(
        "register", help="adopt an existing deployable repository"
    )
    register.add_argument("name")
    register.add_argument("--repository", required=True)
    register.add_argument("--local-path", type=Path, required=True)
    register.add_argument("--domain", required=True)
    register.add_argument("--service", required=True)
    register.add_argument("--compose-project")
    register.add_argument("--port", type=int, required=True)
    register.add_argument("--health-path", default="/health")
    register.add_argument("--memory", default="512M")
    register.add_argument("--cpus", default="0.50")
    register.add_argument("--database", action="store_true")
    register.add_argument("--redis", action="store_true")

    setup = subparsers.add_parser(
        "setup", help="provision and deploy a prepared or registered project"
    )
    setup.add_argument("name")
    setup.add_argument("--private", action="store_true")
    setup.add_argument("--no-deploy", action="store_true")

    for command in ("status", "start", "stop", "restart", "rollback"):
        command_parser = subparsers.add_parser(command)
        command_parser.add_argument("name")

    logs = subparsers.add_parser("logs", help="show project logs")
    logs.add_argument("name")
    logs.add_argument("--tail", type=int, default=100)
    logs.add_argument("--follow", "-f", action="store_true")

    for command in ("deploy", "redeploy"):
        command_parser = subparsers.add_parser(command)
        command_parser.add_argument("name")

    execute = subparsers.add_parser("exec", help="run a command inside an app service")
    execute.add_argument("name")
    execute.add_argument("--service")
    execute.add_argument("arguments", nargs=argparse.REMAINDER)

    doctor = subparsers.add_parser("doctor", help="check one project end to end")
    doctor.add_argument("name")

    open_parser = subparsers.add_parser("open", help="open a project resource")
    open_parser.add_argument("name")
    open_parser.add_argument(
        "target",
        nargs="?",
        choices=("app", "github", "actions", "grafana"),
        default="app",
    )

    secret = subparsers.add_parser("secret", help="manage server-side app secrets")
    secret_subparsers = secret.add_subparsers(dest="secret_command", required=True)
    secret_list = secret_subparsers.add_parser("list", help="list secret names only")
    secret_list.add_argument("name")
    secret_set = secret_subparsers.add_parser("set", help="set one secret securely")
    secret_set.add_argument("name")
    secret_set.add_argument("key")

    archive = subparsers.add_parser("archive", help="stop an app but retain everything")
    archive.add_argument("name")
    archive.add_argument("--confirm", required=True, metavar="NAME")

    destroy = subparsers.add_parser(
        "destroy", help="remove runtime containers and archive server configuration"
    )
    destroy.add_argument("name")
    destroy.add_argument("--confirm", required=True, metavar="NAME")

    restore = subparsers.add_parser(
        "restore", help="restore the latest recoverable runtime archive"
    )
    restore.add_argument("name")
    restore.add_argument("--confirm", required=True, metavar="NAME")
    return parser


def print_projects(registry: Registry, include_archived: bool, as_json: bool) -> None:
    projects = registry.all(include_archived=include_archived)
    if as_json:
        print(json.dumps([project.to_dict() for project in projects], indent=2))
        return
    if not projects:
        print("No registered projects.")
        return
    headings = ("NAME", "STATE", "DOMAIN", "REPOSITORY")
    rows = [
        (project.name, project.lifecycle, project.domain, project.repository)
        for project in projects
    ]
    widths = [
        max(len(headings[index]), *(len(row[index]) for row in rows))
        for index in range(len(headings))
    ]
    print("  ".join(value.ljust(widths[index]) for index, value in enumerate(headings)))
    for row in rows:
        print("  ".join(value.ljust(widths[index]) for index, value in enumerate(row)))


def _create_project(
    arguments: argparse.Namespace,
    root: Path,
    registry: Registry,
    runner: Runner,
    runtime: Runtime,
    github: GitHub,
    settings: Settings,
) -> None:
    name = arguments.name
    try:
        registry.load(name)
    except ProjectError as exc:
        if not str(exc).startswith("unknown project:"):
            raise
    else:
        raise ProjectError(f"project already exists: {name}")

    target = (arguments.target or (root.parent / name)).expanduser().resolve()
    if target.exists() and any(target.iterdir()):
        raise ProjectError(f"target must be empty or absent: {target}")
    repository = arguments.repository or f"{settings.github_owner}/{name}"
    domain = arguments.domain or f"{name}.{settings.base_domain}"
    project = Project(
        name=name,
        repository=repository,
        local_path=os.path.relpath(target, root),
        domain=domain,
        service="api",
        internal_port=arguments.port or settings.default_port,
        health_path=arguments.health_path or settings.default_health_path,
        database=not arguments.no_database,
        redis=arguments.redis,
        lifecycle="provisioning",
        compose_project=name,
        resources=Resources.from_dict(
            {
                "memory": arguments.memory or settings.default_memory,
                "cpus": arguments.cpus or settings.default_cpus,
            }
        ),
    )

    create_command = [
        str(root / "scripts/create-app.sh"),
        "--name",
        project.name,
        "--target",
        str(target),
        "--owner",
        project.repository.split("/", 1)[0],
        "--image",
        project.repository.split("/", 1)[1],
        "--domain",
        project.domain,
        "--port",
        str(project.internal_port),
        "--health-path",
        project.health_path,
        "--memory",
        project.resources.memory,
        "--cpus",
        project.resources.cpus,
    ]
    runner.run(create_command)
    if not runner.dry_run:
        assert_project_definition(project, target)
    if not runner.dry_run:
        registry.save(project)
    try:
        if not arguments.local_only:
            prepare_server(project, root, runner, runtime)
            if not arguments.no_github:
                github.initialize_repository(project, target, arguments.private)
                github.configure_deployment(project)
        prepared = (
            project
            if runner.dry_run
            else registry.update_lifecycle(project, "prepared")
        )
        if (
            not arguments.local_only
            and not arguments.no_github
            and not arguments.no_deploy
        ):
            github.deploy(prepared)
            if not runner.dry_run:
                registry.update_lifecycle(prepared, "active")
        if runner.dry_run:
            print(f"Dry run complete; {project.name} was not created or registered.")
        else:
            print(f"Project registered: {project.name}")
        print(f"Application: {project.public_url}")
        print(f"Repository: https://github.com/{project.repository}")
    except Exception:
        if not runner.dry_run:
            registry.update_lifecycle(project, "setup_failed")
        raise


def _setup_project(
    project: Project,
    arguments: argparse.Namespace,
    root: Path,
    registry: Registry,
    runner: Runner,
    runtime: Runtime,
    github: GitHub,
) -> None:
    if project.lifecycle not in {"prepared", "setup_failed"}:
        raise ProjectError(
            f"setup requires a prepared or failed project, not {project.lifecycle}"
        )
    try:
        prepare_server(project, root, runner, runtime)
        target = project.resolved_local_path(root)
        if github.repository_exists(project.repository):
            github.configure_deployment(project)
        else:
            github.initialize_repository(project, target, arguments.private)
            github.configure_deployment(project)
        if not arguments.no_deploy:
            github.deploy(project)
            if not runner.dry_run:
                registry.update_lifecycle(project, "active")
        elif not runner.dry_run:
            registry.update_lifecycle(project, "prepared")
        print(
            f"{'Would set up' if runner.dry_run else 'Set up'} project: {project.name}"
        )
    except Exception:
        if not runner.dry_run:
            registry.update_lifecycle(project, "setup_failed")
        raise


def _register_project(
    arguments: argparse.Namespace, root: Path, registry: Registry, dry_run: bool
) -> None:
    local_path = arguments.local_path.expanduser().resolve()
    required_paths = [
        local_path / "compose.production.yml",
        local_path / ".github/workflows/deploy.yml",
    ]
    missing = [str(path) for path in required_paths if not path.is_file()]
    if missing:
        raise ProjectError("existing project is missing: " + ", ".join(missing))
    project = Project(
        name=arguments.name,
        repository=arguments.repository,
        local_path=os.path.relpath(local_path, root),
        domain=arguments.domain,
        service=arguments.service,
        compose_project=arguments.compose_project or arguments.name,
        internal_port=arguments.port,
        health_path=arguments.health_path,
        database=arguments.database,
        redis=arguments.redis,
        lifecycle="prepared",
        resources=Resources.from_dict(
            {"memory": arguments.memory, "cpus": arguments.cpus}
        ),
    )
    assert_project_definition(project, local_path)
    if dry_run:
        print(json.dumps(project.to_dict(), indent=2))
    else:
        registry.save(project)
    print(f"Registered existing project: {project.name}")


def read_environment_file(path: Path) -> dict:
    if not path.is_file():
        raise ProjectError(f"missing environment file: {path}")
    values = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line or line.lstrip().startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key] = value
    return values


def prepare_server(
    project: Project, root: Path, runner: Runner, runtime: Runtime
) -> None:
    if project.database:
        runner.run([str(root / "scripts/provision-app.sh"), "--name", project.name])
    else:
        runtime.ensure_app_directory(project)
    runtime.set_secret(project, "APP_ENV", "production")
    if not project.redis:
        return
    platform_environment = read_environment_file(root / "secrets/platform.env")
    redis_password = platform_environment.get("REDIS_PASSWORD", "")
    if not redis_password:
        raise ProjectError("REDIS_PASSWORD is missing from secrets/platform.env")
    encoded_password = urllib.parse.quote(redis_password, safe="")
    runtime.set_secret(
        project,
        "REDIS_URL",
        f"redis://:{encoded_password}@redis:6379/0",
    )
    runtime.set_secret(project, "REDIS_KEY_PREFIX", f"{project.name}:")


def doctor(project: Project, root: Path, runner: Runner, runtime: Runtime) -> None:
    failures = []
    local_path = project.resolved_local_path(root)
    checks = project_definition_checks(project, local_path)
    for passed, label in checks:
        print(("✓" if passed else "✗"), label)
        if not passed:
            failures.append(label)

    try:
        addresses = socket.getaddrinfo(project.domain, 443, type=socket.SOCK_STREAM)
        dns_passed = bool(addresses)
    except socket.gaierror:
        dns_passed = False
    print(("✓" if dns_passed else "✗"), f"DNS: {project.domain}")
    if not dns_passed:
        # There is no wildcard DNS record: each app needs its own (ADR 0002).
        print(
            "  add a DNS record in Cloudflare: "
            f"A {project.domain} → {runtime.server.host} (DNS only)"
        )
        failures.append("DNS")

    try:
        request = urllib.request.Request(project.health_url, method="GET")
        with urllib.request.urlopen(request, timeout=10) as response:
            http_passed = 200 <= response.status < 400
    except (urllib.error.URLError, TimeoutError):
        http_passed = False
    print(("✓" if http_passed else "✗"), f"health: {project.health_url}")
    if not http_passed:
        failures.append("health")

    repository_result = runner.run(
        ["gh", "repo", "view", project.repository, "--json", "nameWithOwner"],
        capture=True,
        check=False,
    )
    repository_passed = repository_result.returncode == 0
    print(("✓" if repository_passed else "✗"), f"GitHub: {project.repository}")
    if not repository_passed:
        failures.append("GitHub")

    remote = runtime.compose(project, ["ps", "--status", "running"], capture=True)
    running = project.service in remote.stdout
    print(("✓" if running else "✗"), f"running service: {project.service}")
    if not running:
        failures.append("running service")
    if failures:
        raise CommandError("doctor found problems: " + ", ".join(failures))


def project_definition_checks(
    project: Project, local_path: Path
) -> list[tuple[bool, str]]:
    compose_path = local_path / "compose.production.yml"
    workflow_path = local_path / ".github/workflows" / project.workflow
    checks = [
        (local_path.is_dir(), f"local project: {local_path}"),
        (compose_path.is_file(), "production Compose file"),
        (workflow_path.is_file(), "deploy workflow"),
    ]
    if not compose_path.is_file():
        return checks
    content = compose_path.read_text(encoding="utf-8")
    checks.extend(
        [
            (project.domain in content, "manifest domain matches Compose"),
            (
                f"sayedstack.monitoring.url={project.health_url}" in content,
                "manifest health URL matches Compose",
            ),
            (
                bool(re.search(rf"(?m)^  {re.escape(project.service)}:\s*$", content)),
                "manifest service matches Compose",
            ),
            (
                f"memory: {project.resources.memory}" in content,
                "manifest memory limit matches Compose",
            ),
        ]
    )
    return checks


def assert_project_definition(project: Project, local_path: Path) -> None:
    failed = [
        label
        for passed, label in project_definition_checks(project, local_path)
        if not passed
    ]
    if failed:
        raise ProjectError("project definition mismatch: " + ", ".join(failed))


def open_project(project: Project, target: str, settings: Settings) -> None:
    urls = {
        "app": project.public_url,
        "github": f"https://github.com/{project.repository}",
        "actions": f"https://github.com/{project.repository}/actions",
        "grafana": (
            settings.grafana_dashboard_url
            + "?"
            + urllib.parse.urlencode(
                {"var-project": project.compose_project, "var-service": "All"}
            )
        ),
    }
    url = urls[target]
    print(url)
    if not webbrowser.open(url):
        raise CommandError(f"could not open browser for {url}")


def require_confirmation(name: str, confirmation: str) -> None:
    if confirmation != name:
        raise ProjectError(f"confirmation must exactly match project name: {name}")


def dispatch(arguments: argparse.Namespace, root: Path) -> None:
    settings = Settings.load(root)
    registry = Registry(root)
    runner = Runner(dry_run=arguments.dry_run)
    runtime = Runtime(root, runner)
    github = GitHub(runtime, runner)

    if arguments.command == "list":
        print_projects(registry, arguments.all, arguments.json)
        return
    if arguments.command == "show":
        print(
            json.dumps(
                registry.load(arguments.name, include_archived=True).to_dict(), indent=2
            )
        )
        return
    if arguments.command == "create":
        _create_project(arguments, root, registry, runner, runtime, github, settings)
        return
    if arguments.command == "register":
        _register_project(arguments, root, registry, runner.dry_run)
        return
    if arguments.command == "restore":
        project = registry.load(arguments.name, include_archived=True)
        if project.lifecycle != "destroyed":
            raise ProjectError("restore requires a destroyed project")
        require_confirmation(project.name, arguments.confirm)
        runtime.restore_runtime(project)
        if not runner.dry_run:
            registry.restore_manifest(project)
        github.set_deploy_enabled(project, True)
        action = "Would restore" if runner.dry_run else "Restored"
        print(f"{action} {project.name} from its latest runtime archive.")
        return

    project = registry.load(arguments.name)
    if arguments.command == "setup":
        _setup_project(project, arguments, root, registry, runner, runtime, github)
        return
    if arguments.command == "status":
        runtime.status(project)
        github.repository_status(project)
    elif arguments.command == "logs":
        if arguments.tail < 1 or arguments.tail > 10000:
            raise ProjectError("--tail must be between 1 and 10000")
        runtime.logs(project, arguments.tail, arguments.follow)
    elif arguments.command == "start":
        runtime.start(project)
        if project.lifecycle == "archived":
            github.set_deploy_enabled(project, True)
            if not runner.dry_run:
                registry.update_lifecycle(project, "active")
    elif arguments.command == "stop":
        runtime.stop(project)
    elif arguments.command == "restart":
        runtime.restart(project)
    elif arguments.command in {"deploy", "redeploy"}:
        github.deploy(project)
    elif arguments.command == "rollback":
        runtime.rollback(project)
    elif arguments.command == "exec":
        service = arguments.service or project.service
        if not SERVICE_PATTERN.fullmatch(service):
            raise ProjectError("invalid service name")
        command = list(arguments.arguments)
        if command and command[0] == "--":
            command = command[1:]
        runtime.exec(project, service, command)
    elif arguments.command == "doctor":
        doctor(project, root, runner, runtime)
    elif arguments.command == "open":
        open_project(project, arguments.target, settings)
    elif arguments.command == "secret":
        if arguments.secret_command == "list":
            runtime.secret_keys(project)
        elif arguments.secret_command == "set":
            first = getpass.getpass(f"{arguments.key}: ")
            second = getpass.getpass(f"Confirm {arguments.key}: ")
            if first != second:
                raise ProjectError("secret values did not match")
            runtime.set_secret(project, arguments.key, first)
            print(f"Updated {arguments.key} for {project.name}.")
    elif arguments.command == "archive":
        require_confirmation(project.name, arguments.confirm)
        github.set_deploy_enabled(project, False)
        runtime.archive_runtime(project)
        if not runner.dry_run:
            registry.update_lifecycle(project, "archived")
        action = "Would archive" if runner.dry_run else "Archived"
        print(f"{action} {project.name}; runtime and data are retained.")
    elif arguments.command == "destroy":
        require_confirmation(project.name, arguments.confirm)
        github.set_deploy_enabled(project, False)
        runtime.destroy_runtime(project)
        if not runner.dry_run:
            registry.archive_manifest(project, "destroyed")
        action = "Would destroy" if runner.dry_run else "Destroyed"
        print(
            f"{action} {project.name} runtime; server files and database are retained."
        )
    else:
        raise ProjectError(f"unsupported command: {arguments.command}")


def main(argv: Sequence[str] | None = None) -> int:
    parser = build_parser()
    arguments = parser.parse_args(argv)
    try:
        dispatch(arguments, repository_root())
        return 0
    except (ProjectError, CommandError) as exc:
        print(f"stackctl: {exc}", file=sys.stderr)
        return 1
