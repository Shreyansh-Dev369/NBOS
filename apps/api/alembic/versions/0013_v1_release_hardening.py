"""NBOS V1 release hardening: align model ID column width and query indexes.

Revision ID: 0013_v1_release_hardening
Revises: 0012_prompt06_ai_intelligence
Create Date: 2026-12-19
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0013_v1_release_hardening"
down_revision: str | Sequence[str] | None = "0012_prompt06_ai_intelligence"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("ai_execution_records") as batch_op:
        batch_op.alter_column(
            "model",
            existing_type=sa.String(length=100),
            type_=sa.String(length=120),
            existing_nullable=False,
        )


def downgrade() -> None:
    with op.batch_alter_table("ai_execution_records") as batch_op:
        batch_op.alter_column(
            "model",
            existing_type=sa.String(length=120),
            type_=sa.String(length=100),
            existing_nullable=False,
        )
