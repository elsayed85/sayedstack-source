"""Builders for valid posts, so each test states only what it is about."""

import uuid
from dataclasses import replace
from datetime import UTC, date, datetime
from typing import Any

from content.platform.settings import DEFAULT_MDX_COMPONENTS
from content.posts.domain.kinds import Kind, Lang
from content.posts.domain.post import Author, Cover, KindFields, Post, PostContent, Seo
from content.posts.domain.rules import ContentRules

NOW = datetime(2026, 12, 6, 12, 0, tzinfo=UTC)
MEDIA = "https://media.example.test"
RULES = ContentRules(allowed_components=DEFAULT_MDX_COMPONENTS, image_url_prefixes=(f"{MEDIA}/",))
AUTHOR = Author(
    sub=uuid.UUID("0193f3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d"), name="Sayed", login="elsayed85", picture=None
)
TOPIC = uuid.UUID("0193f3c4-0000-7000-8000-00000000aaaa")

DESCRIPTION = (
    "A practical walk through the boundaries that keep an agent reliable in production systems today."
)


def content(**overrides: Any) -> PostContent:
    base = PostContent(
        kind=Kind.ARTICLE,
        lang=Lang.EN,
        slug="agent-boundaries",
        title="A reliable agent starts with its boundaries",
        description=DESCRIPTION,
        body_mdx="## Start with the job\n\nWords here.\n",
        topic_ids=(TOPIC,),
        cover=Cover(url=f"{MEDIA}/2026/12/cover.png", alt="Three stages of an agent action"),
        seo=Seo(social_image_url=f"{MEDIA}/2026/12/social.png", social_image_alt="Agent boundaries"),
    )
    return replace(base, **overrides)


def talk_fields(**overrides: Any) -> KindFields:
    return replace(KindFields(event_name="PyCon DE", event_date=date(2026, 4, 1)), **overrides)


def draft_post(**overrides: Any) -> Post:
    return Post.create(id=uuid.uuid7(), content=content(**overrides), author=AUTHOR, now=NOW, rules=RULES)
