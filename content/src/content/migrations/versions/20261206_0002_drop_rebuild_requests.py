"""drop rebuild requests: the sites render on request (ADR 0013)

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-06
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("SET lock_timeout = '5s'")
    op.drop_table("rebuild_requests")  # its index goes with it


def downgrade() -> None:
    op.create_table(
        "rebuild_requests",
        sa.Column("id", sa.BigInteger, sa.Identity(always=True), nullable=False),
        sa.Column("reason", sa.Text, nullable=False),
        sa.Column("requested_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("dispatched_at", sa.DateTime(timezone=True)),
        sa.PrimaryKeyConstraint("id", name="pk_rebuild_requests"),
    )
    op.create_index(
        "ix_rebuild_requests_pending",
        "rebuild_requests",
        ["id"],
        postgresql_where=sa.text("dispatched_at IS NULL"),
    )
