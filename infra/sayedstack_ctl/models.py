from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

NAME_PATTERN = re.compile(r"^[a-z][a-z0-9-]{1,48}[a-z0-9]$")
OWNER_PATTERN = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$")
REPOSITORY_PATTERN = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
DOMAIN_PATTERN = re.compile(r"^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$")
SERVICE_PATTERN = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$")


class ProjectError(ValueError):
    """Raised when a project manifest is invalid."""


@dataclass(frozen=True)
class Resources:
    memory: str = "512M"
    cpus: str = "0.50"

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> Resources:
        memory = str(data.get("memory", "512M"))
        cpus = str(data.get("cpus", "0.50"))
        if not re.fullmatch(r"[1-9][0-9]*(?:K|M|G)", memory):
            raise ProjectError("resources.memory must look like 512M or 1G")
        if not re.fullmatch(r"(?:0\.[0-9]{1,2}|[1-9][0-9]*(?:\.[0-9]{1,2})?)", cpus):
            raise ProjectError("resources.cpus must be a positive number")
        return cls(memory=memory, cpus=cpus)


@dataclass(frozen=True)
class Project:
    name: str
    repository: str
    domain: str
    service: str
    internal_port: int
    health_path: str = "/health"
    local_path: str = ""
    database: bool = True
    redis: bool = False
    lifecycle: str = "active"
    branch: str = "main"
    workflow: str = "deploy.yml"
    compose_project: str = ""
    resources: Resources = field(default_factory=Resources)
    schema_version: int = 1

    def __post_init__(self) -> None:
        if self.schema_version != 1:
            raise ProjectError("unsupported project manifest schema_version")
        if not NAME_PATTERN.fullmatch(self.name):
            raise ProjectError(
                "name must be 3-50 lowercase letters, numbers, or hyphens"
            )
        if not REPOSITORY_PATTERN.fullmatch(self.repository):
            raise ProjectError("repository must look like owner/name")
        if not DOMAIN_PATTERN.fullmatch(self.domain):
            raise ProjectError("domain is not a valid hostname")
        if not SERVICE_PATTERN.fullmatch(self.service):
            raise ProjectError("service is not a valid Compose service name")
        if not 1 <= self.internal_port <= 65535:
            raise ProjectError("internal_port must be between 1 and 65535")
        if not re.fullmatch(r"/[A-Za-z0-9._~/%:@+\-]*", self.health_path):
            raise ProjectError("health_path must be a safe absolute URL path")
        if self.lifecycle not in {
            "provisioning",
            "prepared",
            "active",
            "archived",
            "setup_failed",
            "destroyed",
        }:
            raise ProjectError("lifecycle is not supported")
        if not re.fullmatch(r"[A-Za-z0-9._/-]+", self.branch):
            raise ProjectError("branch contains unsafe characters")
        if not re.fullmatch(r"[A-Za-z0-9._/-]+\.ya?ml", self.workflow):
            raise ProjectError("workflow must be a YAML filename")
        if self.compose_project and not SERVICE_PATTERN.fullmatch(self.compose_project):
            raise ProjectError("compose_project contains unsafe characters")

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> Project:
        required = {"name", "repository", "domain", "service", "internal_port"}
        missing = sorted(required.difference(data))
        if missing:
            raise ProjectError("missing required fields: " + ", ".join(missing))
        for boolean_field in ("database", "redis"):
            if boolean_field in data and not isinstance(data[boolean_field], bool):
                raise ProjectError(f"{boolean_field} must be a JSON boolean")
        resources = data.get("resources", {})
        if not isinstance(resources, dict):
            raise ProjectError("resources must be a JSON object")
        return cls(
            schema_version=int(data.get("schema_version", 1)),
            name=str(data["name"]),
            repository=str(data["repository"]),
            domain=str(data["domain"]),
            service=str(data["service"]),
            internal_port=int(data["internal_port"]),
            health_path=str(data.get("health_path", "/health")),
            local_path=str(data.get("local_path", "")),
            database=bool(data.get("database", True)),
            redis=bool(data.get("redis", False)),
            lifecycle=str(data.get("lifecycle", "active")),
            branch=str(data.get("branch", "main")),
            workflow=str(data.get("workflow", "deploy.yml")),
            compose_project=str(data.get("compose_project", data["name"])),
            resources=Resources.from_dict(resources),
        )

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        ordered = {
            "schema_version": data["schema_version"],
            "name": data["name"],
            "repository": data["repository"],
            "local_path": data["local_path"],
            "domain": data["domain"],
            "service": data["service"],
            "internal_port": data["internal_port"],
            "health_path": data["health_path"],
            "database": data["database"],
            "redis": data["redis"],
            "resources": data["resources"],
            "branch": data["branch"],
            "workflow": data["workflow"],
            "compose_project": data["compose_project"],
            "lifecycle": data["lifecycle"],
        }
        return ordered

    @property
    def public_url(self) -> str:
        return f"https://{self.domain}"

    @property
    def health_url(self) -> str:
        return f"{self.public_url}{self.health_path}"

    def resolved_local_path(self, repository_root: Path) -> Path:
        if not self.local_path:
            return repository_root.parent / self.name
        path = Path(self.local_path).expanduser()
        return (
            path.resolve() if path.is_absolute() else (repository_root / path).resolve()
        )
