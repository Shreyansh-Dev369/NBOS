"""User preferences JSON column for persisted shell and personal settings.

Revision ID: 0009_user_preferences
Revises: 0008_ai_actions_and_usage
Create Date: 2026-12-17
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0009_user_preferences"
down_revision: str | Sequence[str] | None = "0008_ai_actions_and_usage"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _json_type() -> sa.JSON:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        return postgresql.JSONB(astext_type=sa.Text())
    return sa.JSON()


def upgrade() -> None:
    bind = op.get_bind()
    default_expr = sa.text("'{}'::jsonb") if bind.dialect.name == "postgresql" else sa.text("'{}'")
    op.add_column(
        "users",
        sa.Column(
            "preferences_json",
            _json_type(),
            nullable=False,
            server_default=default_expr,
        ),
    )


def downgrade() -> None:
    op.drop_column("users", "preferences_json")
