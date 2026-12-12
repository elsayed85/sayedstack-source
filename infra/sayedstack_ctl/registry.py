from __future__ import annotations

import json
import os
import tempfile
from dataclasses import replace
from pathlib import Path

from .models import Project, ProjectError


class Registry:
    def __init__(self, repository_root: Path) -> None:
        self.repository_root = repository_root.resolve()
        self.directory = self.repository_root / "apps"
        self.archived_directory = self.directory / "archived"

    def manifest_path(self, name: str, archived: bool = False) -> Path:
        directory = self.archived_directory if archived else self.directory
        return directory / f"{name}.json"

    def load(self, name: str, include_archived: bool = False) -> Project:
        paths = [self.manifest_path(name)]
        if include_archived:
            paths.append(self.manifest_path(name, archived=True))
        for path in paths:
            if path.is_file():
                return self._load_path(path)
        raise ProjectError(f"unknown project: {name}")

    def all(self, include_archived: bool = False) -> list[Project]:
        paths = list(self.directory.glob("*.json"))
        if include_archived:
            paths.extend(self.archived_directory.glob("*.json"))
        projects = [self._load_path(path) for path in sorted(paths)]
        return sorted(projects, key=lambda project: project.name)

    def save(self, project: Project, overwrite: bool = False) -> Path:
        self.directory.mkdir(parents=True, exist_ok=True)
        path = self.manifest_path(project.name)
        if path.exists() and not overwrite:
            raise ProjectError(f"project already exists: {project.name}")
        self._atomic_write(path, project)
        return path

    def update_lifecycle(self, project: Project, lifecycle: str) -> Project:
        updated = replace(project, lifecycle=lifecycle)
        self.save(updated, overwrite=True)
        return updated

    def archive_manifest(self, project: Project, lifecycle: str) -> Path:
        updated = replace(project, lifecycle=lifecycle)
        self.archived_directory.mkdir(parents=True, exist_ok=True)
        destination = self.manifest_path(project.name, archived=True)
        self._atomic_write(destination, updated)
        source = self.manifest_path(project.name)
        if source.exists():
            source.unlink()
        return destination

    def restore_manifest(self, project: Project) -> Path:
        source = self.manifest_path(project.name, archived=True)
        if not source.is_file():
            raise ProjectError(f"archived manifest does not exist: {project.name}")
        restored = replace(project, lifecycle="active")
        destination = self.save(restored)
        source.unlink()
        return destination

    @staticmethod
    def _atomic_write(path: Path, project: Project) -> None:
        payload = json.dumps(project.to_dict(), indent=2) + "\n"
        path.parent.mkdir(parents=True, exist_ok=True)
        file_descriptor, temporary_name = tempfile.mkstemp(
            dir=str(path.parent), prefix=f".{path.name}.", text=True
        )
        try:
            with os.fdopen(file_descriptor, "w", encoding="utf-8") as handle:
                handle.write(payload)
            os.chmod(temporary_name, 0o644)
            os.replace(temporary_name, path)
        finally:
            if os.path.exists(temporary_name):
                os.unlink(temporary_name)

    @staticmethod
    def _load_path(path: Path) -> Project:
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise ProjectError(f"cannot read {path}: {exc}") from exc
        project = Project.from_dict(data)
        if project.name != path.stem:
            raise ProjectError(f"manifest name does not match filename: {path}")
        return project
