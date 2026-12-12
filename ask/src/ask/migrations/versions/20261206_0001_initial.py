"""initial schema: topics, threads, messages, likes, IP events and blocks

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

    op.create_table(
        "topics",
        sa.Column("id", UUID, nullable=False),
        sa.Column("slug", sa.Text, nullable=False),
        sa.Column("translations", postgresql.JSONB, nullable=False),
        sa.Column("created_at", TS, nullable=False),
        sa.Column("updated_at", TS, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_topics"),
        sa.UniqueConstraint("slug", name="uq_topics_slug"),
    )

    op.create_table(
        "threads",
        sa.Column("id", UUID, nullable=False),
        sa.Column("kind", sa.Text, nullable=False),
        sa.Column("status", sa.Text, nullable=False),
        sa.Column("title", sa.Text),
        sa.Column("topic_id", UUID),
        sa.Column("asker_sub", UUID),
        sa.Column("return_key_hash", sa.LargeBinary),
        sa.Column("nickname", sa.Text),
        sa.Column("show_identity", sa.Boolean, nullable=False, server_default=sa.text("false")),
        sa.Column("asker_display", postgresql.JSONB),
        sa.Column("post_id", UUID),
        sa.Column("post_snapshot", postgresql.JSONB),
        sa.Column("work", postgresql.JSONB),
        sa.Column("follows_id", UUID),
        sa.Column("ip_hash", sa.LargeBinary),
        sa.Column("like_count", sa.Integer, nullable=False, server_default=sa.text("0")),
        sa.Column("asker_streak", sa.Integer, nullable=False, server_default=sa.text("0")),
        sa.Column("created_at", TS, nullable=False),
        sa.Column("updated_at", TS, nullable=False),
        sa.Column("last_message_at", TS, nullable=False),
        sa.Column("answered_at", TS),
        sa.Column("asker_seen_at", TS),
        sa.PrimaryKeyConstraint("id", name="pk_threads"),
        sa.UniqueConstraint("return_key_hash", name="uq_threads_return_key_hash"),
        sa.ForeignKeyConstraint(
            ["topic_id"], ["topics.id"], name="fk_threads_topic_id_topics", ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["follows_id"], ["threads.id"], name="fk_threads_follows_id_threads", ondelete="SET NULL"
        ),
        sa.CheckConstraint("kind IN ('question', 'conversation')", name="ck_threads_kind"),
        sa.CheckConstraint(
            "(kind = 'question' AND status IN ('pending', 'open', 'answered', 'declined'))"
            " OR (kind = 'conversation' AND status IN ('awaiting_owner', 'awaiting_asker', 'closed'))",
            name="ck_threads_status",
        ),
    )
    op.create_index(
        "ix_threads_kind_status_last_message_at", "threads", ["kind", "status", "last_message_at"]
    )
    op.create_index(
        "ix_threads_post_id_answered", "threads", ["post_id"], postgresql_where=sa.text("status = 'answered'")
    )
    op.create_index("ix_threads_asker_sub", "threads", ["asker_sub"])
    op.create_index("ix_threads_ip_hash_status", "threads", ["ip_hash", "status"])
    op.create_index("ix_threads_follows_id", "threads", ["follows_id"])

    op.create_table(
        "messages",
        sa.Column("id", UUID, nullable=False),
        sa.Column("thread_id", UUID, nullable=False),
        sa.Column("author", sa.Text, nullable=False),
        sa.Column("body", sa.Text, nullable=False),
        sa.Column("created_at", TS, nullable=False),
        sa.Column("edited_at", TS),
        sa.PrimaryKeyConstraint("id", name="pk_messages"),
        sa.ForeignKeyConstraint(
            ["thread_id"], ["threads.id"], name="fk_messages_thread_id_threads", ondelete="CASCADE"
        ),
        sa.CheckConstraint("author IN ('asker', 'owner')", name="ck_messages_author"),
    )
    op.create_index("ix_messages_thread_id_created_at", "messages", ["thread_id", "created_at"])

    op.create_table(
        "likes",
        sa.Column("thread_id", UUID, nullable=False),
        sa.Column("sub", UUID, nullable=False),
        sa.Column("created_at", TS, nullable=False),
        sa.PrimaryKeyConstraint("thread_id", "sub", name="pk_likes"),
        sa.ForeignKeyConstraint(
            ["thread_id"], ["threads.id"], name="fk_likes_thread_id_threads", ondelete="CASCADE"
        ),
    )
    op.create_index("ix_likes_sub", "likes", ["sub"])

    op.create_table(
        "ip_events",
        sa.Column("id", sa.BigInteger, sa.Identity(), nullable=False),
        sa.Column("ip_hash", sa.LargeBinary, nullable=False),
        sa.Column("action", sa.Text, nullable=False),
        sa.Column("created_at", TS, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_ip_events"),
        sa.CheckConstraint("action IN ('thread', 'message')", name="ck_ip_events_action"),
    )
    op.create_index(
        "ix_ip_events_ip_hash_action_created_at", "ip_events", ["ip_hash", "action", "created_at"]
    )

    op.create_table(
        "ip_blocks",
        sa.Column("ip_hash", sa.LargeBinary, nullable=False),
        sa.Column("until", TS, nullable=False),
        sa.PrimaryKeyConstraint("ip_hash", name="pk_ip_blocks"),
    )


def downgrade() -> None:
    for table in ("ip_blocks", "ip_events", "likes", "messages", "threads", "topics"):
        op.drop_table(table)
