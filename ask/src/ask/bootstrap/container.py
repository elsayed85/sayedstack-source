"""Builds every adapter and service once, from settings, with optional test overrides."""

from collections.abc import Callable
from dataclasses import dataclass

import httpx
from fastapi import APIRouter

from ask.bootstrap.bridges import (
    MemberDataForPrivacy,
    NotifierForThreads,
    RetentionStoreForPrivacy,
    ThreadCountsForTopics,
    TopicsForThreads,
)
from ask.notify.adapters.telegram import TelegramSender
from ask.notify.application.notifier import Notifier, NullSender
from ask.notify.application.ports import MessageSender
from ask.platform.clock import Clock, SystemClock
from ask.platform.db import Database
from ask.platform.errors import Problem
from ask.platform.ip_hash import IpHasher
from ask.platform.security.dependencies import Authenticator
from ask.platform.security.jwks import JwksCache
from ask.platform.security.verifier import TokenVerifier
from ask.platform.settings import Settings
from ask.privacy.adapters.http import privacy_router
from ask.privacy.application.retention import RetentionService
from ask.privacy.application.service import PrivacyService
from ask.threads.adapters.content import ContentPostLookup
from ask.threads.adapters.http_admin import admin_router
from ask.threads.adapters.http_asker import THREAD_ERRORS, asker_router, thread_problem
from ask.threads.adapters.http_public import public_router
from ask.threads.adapters.ip_events import PostgresIpEvents
from ask.threads.adapters.repository import PostgresThreadRepository
from ask.threads.application.admin import InboxService
from ask.threads.application.asking import AskingService
from ask.threads.application.limits import LimitService
from ask.threads.application.reading import ReadingService
from ask.threads.domain.limits import LimitPolicy
from ask.topics.adapters.http import TOPIC_ERRORS, topic_problem, topics_router
from ask.topics.adapters.repository import PostgresTopicRepository
from ask.topics.application.service import TopicService


@dataclass(frozen=True)
class Overrides:
    """Test seams. Production passes none."""

    clock: Clock | None = None
    jwks_transport: httpx.AsyncBaseTransport | None = None
    content_transport: httpx.AsyncBaseTransport | None = None
    telegram_transport: httpx.AsyncBaseTransport | None = None


ErrorMapper = Callable[[Exception], Problem]


class Container:
    def __init__(self, settings: Settings, overrides: Overrides) -> None:
        self.settings = settings
        self.overrides = overrides
        self.clock: Clock = overrides.clock or SystemClock()
        self.db = Database(settings.sqlalchemy_url)

        self._auth_http = httpx.AsyncClient(transport=overrides.jwks_transport, follow_redirects=False)
        jwks = JwksCache(self._auth_http, settings.auth_jwks_url, self.clock)
        self.authenticator = Authenticator(
            TokenVerifier(
                jwks, issuer=settings.auth_issuer, audience=settings.api_audience, clock=self.clock
            ),
            realm="api.sayedstack.com",
        )
        self.internal_authenticator = Authenticator(
            TokenVerifier(
                jwks,
                issuer=settings.auth_issuer,
                audience=settings.internal_audience,
                clock=self.clock,
                services={"service:auth"},
            ),
            realm="internal",
        )

        self._content_http = httpx.AsyncClient(transport=overrides.content_transport, follow_redirects=False)
        self.threads = PostgresThreadRepository(self.db)
        self.ip_events = PostgresIpEvents(self.db)
        topic_repo = PostgresTopicRepository(self.db)
        topic_directory = TopicsForThreads(topic_repo)
        self.topics = TopicService(self.db, topic_repo, ThreadCountsForTopics(self.threads), self.clock)
        policy = LimitPolicy(
            threads_per_hour=settings.limit_threads_per_hour,
            threads_per_day=settings.limit_threads_per_day,
            messages_per_day=settings.limit_messages_per_day,
            pending_member=settings.limit_pending_member,
            pending_anonymous=settings.limit_pending_anonymous,
        )
        self._telegram_http = httpx.AsyncClient(
            transport=overrides.telegram_transport, follow_redirects=False
        )
        sender: MessageSender = NullSender()
        if settings.telegram_bot_token is not None and settings.telegram_chat_id is not None:
            sender = TelegramSender(
                self._telegram_http, settings.telegram_bot_token, settings.telegram_chat_id
            )
        self.notifier = Notifier(sender, self.clock, settings.dashboard_url)
        posts = ContentPostLookup(
            self._content_http, settings.content_api_url, timeout=settings.content_timeout_seconds
        )
        self.asking = AskingService(
            self.db,
            self.threads,
            posts,
            LimitService(policy, self.ip_events, self.threads, self.clock),
            NotifierForThreads(self.notifier),
            topic_directory,
            self.clock,
        )
        self.inbox = InboxService(self.db, self.threads, posts, topic_directory, self.ip_events, self.clock)
        self.privacy = PrivacyService(self.db, MemberDataForPrivacy(self.threads, topic_directory))
        self.retention = RetentionService(
            self.db, RetentionStoreForPrivacy(self.db, self.threads, self.ip_events), self.clock
        )
        self.reading = ReadingService(self.db, self.threads, topic_directory, self.clock)
        self.ip_hasher = IpHasher(settings.ip_hash_key.get_secret_value())

    async def stop(self) -> None:
        await self._auth_http.aclose()
        await self._content_http.aclose()
        await self._telegram_http.aclose()
        await self.db.dispose()

    async def check_ready(self) -> None:
        await self.db.ping()

    def routers(self) -> list[APIRouter]:
        return [
            asker_router(self.asking, self.authenticator, self.ip_hasher),
            public_router(self.reading, self.authenticator),
            topics_router(self.topics, self.authenticator),
            admin_router(self.inbox, self.authenticator),
            privacy_router(self.privacy, self.internal_authenticator),
        ]

    def error_mappers(self) -> list[tuple[tuple[type[Exception], ...], ErrorMapper]]:
        return [(THREAD_ERRORS, thread_problem), (TOPIC_ERRORS, topic_problem)]
