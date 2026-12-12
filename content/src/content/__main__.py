"""Command line: `content serve | migrate | openapi | healthcheck`."""

import argparse
import json
import os
import sys
import urllib.request
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from content.platform.settings import Settings


def _settings() -> Settings:
    from content.platform.settings import SettingsError, load_settings

    try:
        return load_settings(os.environ)
    except SettingsError as exc:
        print(exc, file=sys.stderr)
        raise SystemExit(2) from None


def serve() -> None:
    import uvicorn

    from content.bootstrap.app import create_app
    from content.platform.logging import configure_logging

    settings = _settings()
    configure_logging(settings.log_level)
    uvicorn.run(
        create_app(settings),
        host="0.0.0.0",  # noqa: S104 (inside the container; only Traefik reaches it)
        port=settings.http_port,
        log_config=None,
        access_log=False,
        proxy_headers=False,
        server_header=False,
        timeout_graceful_shutdown=20,
    )


def migrate() -> None:
    from content.platform.db import run_migrations
    from content.platform.logging import configure_logging

    settings = _settings()
    configure_logging(settings.log_level)
    run_migrations(settings.sqlalchemy_url)


def openapi() -> None:
    from content.bootstrap.app import openapi_document

    print(json.dumps(openapi_document(), indent=2, ensure_ascii=False))


def healthcheck() -> None:
    port = os.environ.get("HTTP_PORT", "8000")
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=3) as res:
            raise SystemExit(0 if res.status == 200 else 1)
    except OSError:
        raise SystemExit(1) from None


def main() -> None:
    parser = argparse.ArgumentParser(prog="content")
    parser.add_argument("command", choices=["serve", "migrate", "openapi", "healthcheck"])
    command = parser.parse_args().command
    {"serve": serve, "migrate": migrate, "openapi": openapi, "healthcheck": healthcheck}[command]()


if __name__ == "__main__":
    main()
