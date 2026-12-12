"""Tables owned by the posts module: posts, topics, series, the post/topic link and draft previews."""

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    Table,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID

from content.platform.db import metadata

topics = Table(
    "topics",
    metadata,
    Column("id", UUID(as_uuid=True), primary_key=True),
    Column("slug", Text, nullable=False, unique=True),
    Column("translations", JSONB, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
)

series = Table(
    "series",
    metadata,
    Column("id", UUID(as_uuid=True), primary_key=True),
    Column("slug", Text, nullable=False, unique=True),
    Column("translations", JSONB, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
)

posts = Table(
    "posts",
    metadata,
    Column("id", UUID(as_uuid=True), primary_key=True),
    Column("kind", Text, nullable=False),
    Column("lang", Text, nullable=False),
    Column("slug", Text, nullable=False),
    Column("translation_key", Text),
    Column("title", Text, nullable=False),
    Column("description", Text, nullable=False),
    Column("body_mdx", Text, nullable=False),
    Column("tags", ARRAY(Text), nullable=False),
    Column("cover_url", Text),
    Column("cover_alt", Text),
    Column("cover_credit", Text),
    Column("cover_caption", Text),
    Column("seo_title", Text),
    Column("seo_description", Text),
    Column("social_image_url", Text),
    Column("social_image_alt", Text),
    Column("canonical_url", Text),
    Column("noindex", Boolean, nullable=False),
    Column("external_url", Text),
    Column("event_name", Text),
    Column("event_date", Date),
    Column("slides_url", Text),
    Column("video_url", Text),
    Column("series_id", UUID(as_uuid=True), ForeignKey("series.id", ondelete="RESTRICT")),
    Column("series_position", Integer),
    Column("reading_minutes", Integer, nullable=False),
    Column("status", Text, nullable=False),
    Column("published_at", DateTime(timezone=True)),
    Column("revision", Integer, nullable=False),
    Column("author_sub", UUID(as_uuid=True), nullable=False),
    Column("author_name", Text, nullable=False),
    Column("author_login", Text, nullable=False),
    Column("author_picture", Text),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    CheckConstraint("kind IN ('article', 'note', 'snippet', 'talk', 'link')", name="kind"),
    CheckConstraint("lang IN ('en', 'de', 'ar')", name="lang"),
    CheckConstraint("status IN ('draft', 'published')", name="status"),
    CheckConstraint("status = 'draft' OR published_at IS NOT NULL", name="published_has_date"),
    CheckConstraint("(series_id IS NULL) = (series_position IS NULL)", name="series_position"),
    CheckConstraint("series_position IS NULL OR series_position >= 1", name="series_position_positive"),
    UniqueConstraint("lang", "slug"),
    UniqueConstraint("series_id", "lang", "series_position"),
    Index(
        "uq_posts_lang_translation_key",
        "lang",
        "translation_key",
        unique=True,
        postgresql_where=text("translation_key IS NOT NULL"),
    ),
    Index("ix_posts_public_feed", "status", "lang", text("published_at DESC"), text("id DESC")),
    Index("ix_posts_tags", "tags", postgresql_using="gin"),
)

post_topics = Table(
    "post_topics",
    metadata,
    Column("post_id", UUID(as_uuid=True), ForeignKey("posts.id", ondelete="CASCADE"), primary_key=True),
    Column("topic_id", UUID(as_uuid=True), ForeignKey("topics.id", ondelete="RESTRICT"), primary_key=True),
    Column("position", SmallInteger, nullable=False),
    Index("ix_post_topics_topic_id", "topic_id"),
)

# Draft previews (ADR 0018). `content` is the post as the admin API takes it; nothing references this table.
post_previews = Table(
    "post_previews",
    metadata,
    Column("id", Text, primary_key=True),
    Column("post_id", UUID(as_uuid=True), nullable=False),
    Column("content", JSONB, nullable=False),
    Column("author", JSONB, nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    Column("expires_at", DateTime(timezone=True), nullable=False),
    Index("ix_post_previews_expires_at", "expires_at"),
)
