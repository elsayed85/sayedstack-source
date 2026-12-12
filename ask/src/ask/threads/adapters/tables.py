"""Tables owned by the threads module: threads, messages, likes and the short-lived IP records."""

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    Table,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID

from ask.platform.db import metadata

TS = DateTime(timezone=True)

threads = Table(
    "threads",
    metadata,
    Column("id", UUID(as_uuid=True), primary_key=True),
    Column("kind", Text, nullable=False),
    Column("status", Text, nullable=False),
    Column("title", Text),
    # topics belong to the topics module; the foreign key only keeps the database consistent
    Column("topic_id", UUID(as_uuid=True), ForeignKey("topics.id", ondelete="RESTRICT")),
    Column("asker_sub", UUID(as_uuid=True)),
    Column("return_key_hash", LargeBinary, unique=True),
    Column("nickname", Text),
    Column("show_identity", Boolean, nullable=False, server_default=text("false")),
    Column("asker_display", JSONB(none_as_null=True)),
    Column("post_id", UUID(as_uuid=True)),
    Column("post_snapshot", JSONB(none_as_null=True)),
    Column("work", JSONB(none_as_null=True)),
    Column("follows_id", UUID(as_uuid=True), ForeignKey("threads.id", ondelete="SET NULL")),
    Column("ip_hash", LargeBinary),
    Column("like_count", Integer, nullable=False, server_default=text("0")),
    Column("asker_streak", Integer, nullable=False, server_default=text("0")),
    Column("created_at", TS, nullable=False),
    Column("updated_at", TS, nullable=False),
    Column("last_message_at", TS, nullable=False),
    Column("answered_at", TS),
    Column("asker_seen_at", TS),
    CheckConstraint("kind IN ('question', 'conversation')", name="kind"),
    CheckConstraint(
        "(kind = 'question' AND status IN ('pending', 'open', 'answered', 'declined'))"
        " OR (kind = 'conversation' AND status IN ('awaiting_owner', 'awaiting_asker', 'closed'))",
        name="status",
    ),
    Index("ix_threads_kind_status_last_message_at", "kind", "status", "last_message_at"),
    Index("ix_threads_post_id_answered", "post_id", postgresql_where=text("status = 'answered'")),
    Index("ix_threads_asker_sub", "asker_sub"),
    Index("ix_threads_ip_hash_status", "ip_hash", "status"),
    Index("ix_threads_follows_id", "follows_id"),
)

messages = Table(
    "messages",
    metadata,
    Column("id", UUID(as_uuid=True), primary_key=True),
    Column("thread_id", UUID(as_uuid=True), ForeignKey("threads.id", ondelete="CASCADE"), nullable=False),
    Column("author", Text, nullable=False),
    Column("body", Text, nullable=False),
    Column("created_at", TS, nullable=False),
    Column("edited_at", TS),
    CheckConstraint("author IN ('asker', 'owner')", name="author"),
    Index("ix_messages_thread_id_created_at", "thread_id", "created_at"),
)

likes = Table(
    "likes",
    metadata,
    Column("thread_id", UUID(as_uuid=True), ForeignKey("threads.id", ondelete="CASCADE"), primary_key=True),
    Column("sub", UUID(as_uuid=True), primary_key=True),
    Column("created_at", TS, nullable=False),
    Index("ix_likes_sub", "sub"),
)

ip_events = Table(
    "ip_events",
    metadata,
    Column("id", BigInteger, primary_key=True, autoincrement=True),
    Column("ip_hash", LargeBinary, nullable=False),
    Column("action", Text, nullable=False),
    Column("created_at", TS, nullable=False),
    CheckConstraint("action IN ('thread', 'message')", name="action"),
    Index("ix_ip_events_ip_hash_action_created_at", "ip_hash", "action", "created_at"),
)

ip_blocks = Table(
    "ip_blocks",
    metadata,
    Column("ip_hash", LargeBinary, primary_key=True),
    Column("until", TS, nullable=False),
)
