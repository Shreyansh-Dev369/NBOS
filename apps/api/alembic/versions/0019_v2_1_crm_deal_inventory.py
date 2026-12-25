"""NBOS V2.1 CRM deal product linkage for explicit inventory reservation.

Revision ID: 0019_v2_1_crm_deal_inventory
Revises: 0018_v2_marketing_helpdesk
Create Date: 2026-12-20
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0019_v2_1_crm_deal_inventory"
down_revision: str | Sequence[str] | None = "0018_v2_marketing_helpdesk"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "crm_deals",
        sa.Column(
            "product_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("erp_products.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "crm_deals",
        sa.Column(
            "warehouse_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("warehouses.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "crm_deals",
        sa.Column("product_quantity", sa.Numeric(14, 3), nullable=True),
    )
    op.add_column(
        "crm_deals",
        sa.Column(
            "auto_reserve_on_win",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )
    op.create_index("ix_crm_deals_product_id", "crm_deals", ["product_id"])
    op.create_index("ix_crm_deals_warehouse_id", "crm_deals", ["warehouse_id"])


def downgrade() -> None:
    op.drop_index("ix_crm_deals_warehouse_id", table_name="crm_deals")
    op.drop_index("ix_crm_deals_product_id", table_name="crm_deals")
    op.drop_column("crm_deals", "auto_reserve_on_win")
    op.drop_column("crm_deals", "product_quantity")
    op.drop_column("crm_deals", "warehouse_id")
    op.drop_column("crm_deals", "product_id")
