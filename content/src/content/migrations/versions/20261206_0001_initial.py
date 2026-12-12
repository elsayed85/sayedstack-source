"""initial schema: posts, topics, series, media, rebuild requests

Revision ID: 0001
Revises:
Create Date: 2026-12-06
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUID = postgresql.UUID(as_uuid=True)
TS = sa.DateTime(timezone=True)


def upgrade() -> None:
    op.execute("SET lock_timeout = '5s'")
    op.execute("SET statement_timeout = '60s'")

    for name in ("topics", "series"):
        op.create_table(
            name,
            sa.Column("id", UUID, primary_key=True),
            sa.Column("slug", sa.Text, nullable=False),
            sa.Column("translations", postgresql.JSONB, nullable=False),
            sa.Column("created_at", TS, nullable=False),
            sa.Column("updated_at", TS, nullable=False),
            sa.PrimaryKeyConstraint("id", name=f"pk_{name}"),
            sa.UniqueConstraint("slug", name=f"uq_{name}_slug"),
        )

    op.create_table(
        "posts",
        sa.Column("id", UUID, nullable=False),
        sa.Column("kind", sa.Text, nullable=False),
        sa.Column("lang", sa.Text, nullable=False),
        sa.Column("slug", sa.Text, nullable=False),
        sa.Column("translation_key", sa.Text),
        sa.Column("title", sa.Text, nullable=False),
        sa.Column("description", sa.Text, nullable=False),
        sa.Column("body_mdx", sa.Text, nullable=False),
        sa.Column("tags", postgresql.ARRAY(sa.Text), nullable=False),
        sa.Column("cover_url", sa.Text),
        sa.Column("cover_alt", sa.Text),
        sa.Column("cover_credit", sa.Text),
        sa.Column("cover_caption", sa.Text),
        sa.Column("seo_title", sa.Text),
        sa.Column("seo_description", sa.Text),
        sa.Column("social_image_url", sa.Text),
        sa.Column("social_image_alt", sa.Text),
        sa.Column("canonical_url", sa.Text),
        sa.Column("noindex", sa.Boolean, nullable=False),
        sa.Column("external_url", sa.Text),
        sa.Column("event_name", sa.Text),
        sa.Column("event_date", sa.Date),
        sa.Column("slides_url", sa.Text),
        sa.Column("video_url", sa.Text),
        sa.Column("series_id", UUID),
        sa.Column("series_position", sa.Integer),
        sa.Column("reading_minutes", sa.Integer, nullable=False),
        sa.Column("status", sa.Text, nullable=False),
        sa.Column("published_at", TS),
        sa.Column("revision", sa.Integer, nullable=False),
        sa.Column("author_sub", UUID, nullable=False),
        sa.Column("author_name", sa.Text, nullable=False),
        sa.Column("author_login", sa.Text, nullable=False),
        sa.Column("author_picture", sa.Text),
        sa.Column("created_at", TS, nullable=False),
        sa.Column("updated_at", TS, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_posts"),
        sa.ForeignKeyConstraint(
            ["series_id"], ["series.id"], name="fk_posts_series_id_series", ondelete="RESTRICT"
        ),
        sa.CheckConstraint("kind IN ('article', 'note', 'snippet', 'talk', 'link')", name="ck_posts_kind"),
        sa.CheckConstraint("lang IN ('en', 'de', 'ar')", name="ck_posts_lang"),
        sa.CheckConstraint("status IN ('draft', 'published')", name="ck_posts_status"),
        sa.CheckConstraint(
            "status = 'draft' OR published_at IS NOT NULL", name="ck_posts_published_has_date"
        ),
        sa.CheckConstraint(
            "(series_id IS NULL) = (series_position IS NULL)", name="ck_posts_series_position"
        ),
        sa.CheckConstraint(
            "series_position IS NULL OR series_position >= 1", name="ck_posts_series_position_positive"
        ),
        sa.UniqueConstraint("lang", "slug", name="uq_posts_lang_slug"),
        sa.UniqueConstraint(
            "series_id", "lang", "series_position", name="uq_posts_series_id_lang_series_position"
        ),
    )
    op.create_index(
        "uq_posts_lang_translation_key",
        "posts",
        ["lang", "translation_key"],
        unique=True,
        postgresql_where=sa.text("translation_key IS NOT NULL"),
    )
    op.create_index(
        "ix_posts_public_feed",
        "posts",
        ["status", "lang", sa.text("published_at DESC"), sa.text("id DESC")],
    )
    op.create_index("ix_posts_tags", "posts", ["tags"], postgresql_using="gin")

    op.create_table(
        "post_topics",
        sa.Column("post_id", UUID, nullable=False),
        sa.Column("topic_id", UUID, nullable=False),
        sa.Column("position", sa.SmallInteger, nullable=False),
        sa.PrimaryKeyConstraint("post_id", "topic_id", name="pk_post_topics"),
        sa.ForeignKeyConstraint(
            ["post_id"], ["posts.id"], name="fk_post_topics_post_id_posts", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["topic_id"], ["topics.id"], name="fk_post_topics_topic_id_topics", ondelete="RESTRICT"
        ),
    )
    op.create_index("ix_post_topics_topic_id", "post_topics", ["topic_id"])

    op.create_table(
        "media",
        sa.Column("id", UUID, nullable=False),
        sa.Column("storage_key", sa.Text, nullable=False),
        sa.Column("url", sa.Text, nullable=False),
        sa.Column("content_type", sa.Text, nullable=False),
        sa.Column("size_bytes", sa.Integer, nullable=False),
        sa.Column("width", sa.Integer),
        sa.Column("height", sa.Integer),
        sa.Column("sha256", sa.Text, nullable=False),
        sa.Column("original_filename", sa.Text, nullable=False),
        sa.Column("uploaded_by", UUID, nullable=False),
        sa.Column("created_at", TS, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_media"),
        sa.UniqueConstraint("storage_key", name="uq_media_storage_key"),
        sa.UniqueConstraint("url", name="uq_media_url"),
        sa.UniqueConstraint("sha256", name="uq_media_sha256"),
    )

    op.create_table(
        "rebuild_requests",
        sa.Column("id", sa.BigInteger, sa.Identity(always=True), nullable=False),
        sa.Column("reason", sa.Text, nullable=False),
        sa.Column("requested_at", TS, nullable=False),
        sa.Column("dispatched_at", TS),
        sa.PrimaryKeyConstraint("id", name="pk_rebuild_requests"),
    )
    op.create_index(
        "ix_rebuild_requests_pending",
        "rebuild_requests",
        ["id"],
        postgresql_where=sa.text("dispatched_at IS NULL"),
    )


def downgrade() -> None:
    for table in ("rebuild_requests", "media", "post_topics", "posts", "series", "topics"):
        op.drop_table(table)
