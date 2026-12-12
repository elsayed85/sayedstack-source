"""Builds every adapter and service once, from settings, with optional test overrides."""

from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

import httpx
from fastapi import APIRouter

from content.bootstrap.bridges import MediaImageInfo
from content.media.adapters import http as media_http
from content.media.adapters.inspection import PillowInspector
from content.media.adapters.repository import PostgresMediaRepository
from content.media.adapters.storage import LocalStorage, R2Storage, r2_client
from content.media.application.ports import MediaStorage
from content.media.application.service import MediaService
from content.platform.clock import Clock, SystemClock
from content.platform.db import Database
from content.platform.errors import Problem
from content.platform.security.dependencies import Authenticator
from content.platform.security.jwks import JwksCache
from content.platform.security.verifier import TokenVerifier
from content.platform.settings import Settings
from content.posts.adapters import http as posts_http
from content.posts.adapters.catalog_queries import PostgresCatalogQueries
from content.posts.adapters.previews import PostgresPreviewRepository
from content.posts.adapters.repositories import PostgresPostRepository, PostgresTermRepository
from content.posts.application.catalog import Catalog
from content.posts.application.posts import PostService
from content.posts.application.previews import PreviewService
from content.posts.application.taxonomy import TermService
from content.posts.domain.rules import ContentRules
from content.posts.domain.taxonomy import Series, Topic


@dataclass(frozen=True)
class Overrides:
    """Test seams. Production passes none."""

    clock: Clock | None = None
    jwks_transport: httpx.AsyncBaseTransport | None = None


ErrorMapper = Callable[[Exception], Problem]


class Container:
    def __init__(self, settings: Settings, overrides: Overrides) -> None:
        self.settings = settings
        self.clock: Clock = overrides.clock or SystemClock()
        self.db = Database(settings.sqlalchemy_url)

        self._auth_http = httpx.AsyncClient(transport=overrides.jwks_transport, follow_redirects=False)
        verifier = TokenVerifier(
            JwksCache(self._auth_http, settings.auth_jwks_url, self.clock),
            issuer=settings.auth_issuer,
            audience=settings.api_audience,
            clock=self.clock,
        )
        self.authenticator = Authenticator(verifier, realm="api.sayedstack.com")

        # media
        self.media = MediaService(
            tx=self.db,
            media=PostgresMediaRepository(self.db),
            storage=_media_storage(settings),
            inspector=PillowInspector(),
            clock=self.clock,
            public_base_url=settings.media_public_base_url,
            max_bytes=settings.media_max_bytes,
        )

        # posts
        rules = ContentRules(
            allowed_components=settings.mdx_components,
            image_url_prefixes=(settings.media_public_base_url.rstrip("/") + "/",),
        )
        self.posts = PostService(
            tx=self.db,
            posts=PostgresPostRepository(self.db),
            images=MediaImageInfo(self.media),
            clock=self.clock,
            rules=rules,
        )
        self.topics = TermService(
            kind=Topic,
            name="topic",
            tx=self.db,
            terms=PostgresTermRepository(self.db, Topic),
            clock=self.clock,
        )
        self.series = TermService(
            kind=Series,
            name="series",
            tx=self.db,
            terms=PostgresTermRepository(self.db, Series),
            clock=self.clock,
        )
        self.catalog = Catalog(tx=self.db, queries=PostgresCatalogQueries(self.db))
        self.previews = PreviewService(
            tx=self.db,
            previews=PostgresPreviewRepository(self.db),
            posts=PostgresPostRepository(self.db),
            catalog=self.catalog,
            clock=self.clock,
        )

    async def stop(self) -> None:
        await self._auth_http.aclose()
        await self.db.dispose()

    async def check_ready(self) -> None:
        await self.db.ping()

    def routers(self) -> list[APIRouter]:
        require = self.authenticator.require
        return [
            posts_http.public_router(self.catalog, self.previews),
            posts_http.admin_router(self.posts, self.previews, self.topics, self.series, require),
            media_http.admin_router(self.media, require),
        ]

    def error_mappers(self) -> list[tuple[tuple[type[Exception], ...], ErrorMapper]]:
        return [
            (posts_http.HANDLED_ERRORS, posts_http.to_problem),
            (media_http.HANDLED_ERRORS, media_http.to_problem),
        ]


def _media_storage(settings: Settings) -> MediaStorage:
    if settings.media_storage == "local":
        return LocalStorage(Path(settings.media_local_dir))
    # Settings validation guarantees every R2 value is present when storage is r2.
    assert settings.r2_endpoint and settings.r2_bucket
    assert settings.r2_access_key_id and settings.r2_secret_access_key
    client = r2_client(
        settings.r2_endpoint,
        settings.r2_access_key_id.get_secret_value(),
        settings.r2_secret_access_key.get_secret_value(),
    )
    return R2Storage(client, settings.r2_bucket)
