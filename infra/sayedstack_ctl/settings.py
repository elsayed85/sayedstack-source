from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path

from .models import DOMAIN_PATTERN, OWNER_PATTERN, ProjectError, Resources


@dataclass(frozen=True)
class Settings:
    github_owner: str
    base_domain: str
    grafana_dashboard_url: str
    default_port: int = 8000
    default_health_path: str = "/health"
    default_memory: str = "512M"
    default_cpus: str = "0.50"

    @classmethod
    def load(cls, repository_root: Path) -> Settings:
        path = repository_root / "stackctl.json"
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise ProjectError(f"cannot read {path}: {exc}") from exc
        required = {"github_owner", "base_domain", "grafana_dashboard_url"}
        missing = sorted(required.difference(data))
        if missing:
            raise ProjectError("stackctl.json is missing: " + ", ".join(missing))
        settings = cls(
            github_owner=str(data["github_owner"]),
            base_domain=str(data["base_domain"]),
            grafana_dashboard_url=str(data["grafana_dashboard_url"]),
            default_port=int(data.get("default_port", 8000)),
            default_health_path=str(data.get("default_health_path", "/health")),
            default_memory=str(data.get("default_memory", "512M")),
            default_cpus=str(data.get("default_cpus", "0.50")),
        )
        settings.validate()
        return settings

    def validate(self) -> None:
        if not OWNER_PATTERN.fullmatch(self.github_owner):
            raise ProjectError("github_owner is invalid")
        if not DOMAIN_PATTERN.fullmatch(self.base_domain):
            raise ProjectError("base_domain is invalid")
        if not self.grafana_dashboard_url.startswith("https://"):
            raise ProjectError("grafana_dashboard_url must use HTTPS")
        if not 1024 <= self.default_port <= 65535:
            raise ProjectError("default_port must be between 1024 and 65535")
        if not re.fullmatch(r"/[A-Za-z0-9._~/%:@+\-]*", self.default_health_path):
            raise ProjectError("default_health_path is invalid")
        Resources.from_dict({"memory": self.default_memory, "cpus": self.default_cpus})
