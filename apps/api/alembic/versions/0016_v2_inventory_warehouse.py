"""NBOS V2 Inventory & Multi-Warehouse schema.

Revision ID: 0016_v2_inventory_warehouse
Revises: 0015_v2_payroll
Create Date: 2026-12-20
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0016_v2_inventory_warehouse"
down_revision: str | Sequence[str] | None = "0015_v2_payroll"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("erp_products") as batch_op:
        batch_op.add_column(
            sa.Column("min_stock_level", sa.Numeric(14, 3), nullable=False, server_default="0.000")
        )
        batch_op.add_column(sa.Column("max_stock_level", sa.Numeric(14, 3), nullable=True))
        batch_op.add_column(
            sa.Column("reorder_point", sa.Numeric(14, 3), nullable=False, server_default="0.000")
        )
        batch_op.add_column(
            sa.Column("reorder_quantity", sa.Numeric(14, 3), nullable=False, server_default="0.000")
        )
        batch_op.add_column(
            sa.Column("valuation_method", sa.String(length=24), nullable=False, server_default="weighted_avg")
        )
        batch_op.add_column(
            sa.Column("allow_negative_stock", sa.Boolean(), nullable=False, server_default=sa.false())
        )

    op.create_table(
        "warehouses",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=140), nullable=False),
        sa.Column("warehouse_type", sa.String(length=32), nullable=False, server_default="fulfillment"),
        sa.Column("address", sa.Text(), nullable=False, server_default=""),
        sa.Column("city", sa.String(length=80), nullable=False, server_default=""),
        sa.Column("country", sa.String(length=80), nullable=False, server_default=""),
        sa.Column(
            "manager_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "code", name="uq_wh_org_code"),
    )
    op.create_index("ix_warehouses_organization_id", "warehouses", ["organization_id"])

    op.create_table(
        "warehouse_zones",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "warehouse_id",
            sa.Uuid(),
            sa.ForeignKey("warehouses.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("zone_type", sa.String(length=32), nullable=False, server_default="ambient"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("warehouse_id", "code", name="uq_wh_zone_code"),
    )
    op.create_index("ix_warehouse_zones_organization_id", "warehouse_zones", ["organization_id"])
    op.create_index("ix_warehouse_zones_warehouse_id", "warehouse_zones", ["warehouse_id"])

    op.create_table(
        "warehouse_locations",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "warehouse_id",
            sa.Uuid(),
            sa.ForeignKey("warehouses.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "zone_id",
            sa.Uuid(),
            sa.ForeignKey("warehouse_zones.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("code", sa.String(length=48), nullable=False),
        sa.Column("aisle", sa.String(length=24), nullable=False, server_default=""),
        sa.Column("rack", sa.String(length=24), nullable=False, server_default=""),
        sa.Column("bin_label", sa.String(length=32), nullable=False, server_default=""),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("warehouse_id", "code", name="uq_wh_loc_code"),
    )
    op.create_index("ix_warehouse_locations_organization_id", "warehouse_locations", ["organization_id"])
    op.create_index("ix_warehouse_locations_warehouse_id", "warehouse_locations", ["warehouse_id"])

    # Extend shared erp_inventory_movements table
    with op.batch_alter_table("erp_inventory_movements") as batch_op:
        batch_op.alter_column(
            "movement_type",
            existing_type=sa.String(length=24),
            type_=sa.String(length=32),
            existing_nullable=False,
        )
        batch_op.add_column(sa.Column("warehouse_id", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("location_id", sa.Uuid(), nullable=True))
        batch_op.add_column(
            sa.Column("stock_bucket", sa.String(length=24), nullable=False, server_default="available")
        )
        batch_op.add_column(sa.Column("balance_after", sa.Numeric(14, 3), nullable=True))
        batch_op.add_column(sa.Column("unit_cost", sa.Numeric(14, 2), nullable=True))
        batch_op.add_column(
            sa.Column("source_module", sa.String(length=32), nullable=False, server_default="erp_core")
        )
        batch_op.add_column(sa.Column("idempotency_key", sa.String(length=120), nullable=True))
        batch_op.create_index("ix_erp_inventory_movements_warehouse_id", ["warehouse_id"])
        batch_op.create_index(
            "uq_erp_inv_org_idem", ["organization_id", "idempotency_key"], unique=True
        )
        batch_op.create_foreign_key(
            "fk_erp_inv_warehouse", "warehouses", ["warehouse_id"], ["id"], ondelete="SET NULL"
        )
        batch_op.create_foreign_key(
            "fk_erp_inv_location", "warehouse_locations", ["location_id"], ["id"], ondelete="SET NULL"
        )

    op.create_table(
        "warehouse_stock_levels",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "warehouse_id",
            sa.Uuid(),
            sa.ForeignKey("warehouses.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "product_id",
            sa.Uuid(),
            sa.ForeignKey("erp_products.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("on_hand_qty", sa.Numeric(14, 3), nullable=False, server_default="0.000"),
        sa.Column("reserved_qty", sa.Numeric(14, 3), nullable=False, server_default="0.000"),
        sa.Column("damaged_qty", sa.Numeric(14, 3), nullable=False, server_default="0.000"),
        sa.Column("in_transit_qty", sa.Numeric(14, 3), nullable=False, server_default="0.000"),
        sa.Column("avg_unit_cost", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "warehouse_id", "product_id", name="uq_wh_stock_org_wh_prod"),
    )
    op.create_index("ix_warehouse_stock_levels_organization_id", "warehouse_stock_levels", ["organization_id"])
    op.create_index("ix_wh_stock_org_prod", "warehouse_stock_levels", ["organization_id", "product_id"])

    op.create_table(
        "inventory_reservations",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "product_id",
            sa.Uuid(),
            sa.ForeignKey("erp_products.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "warehouse_id",
            sa.Uuid(),
            sa.ForeignKey("warehouses.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("quantity", sa.Numeric(14, 3), nullable=False),
        sa.Column("reference_type", sa.String(length=48), nullable=False, server_default="sale_order"),
        sa.Column("reference_id", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="active"),
        sa.Column("notes", sa.String(length=255), nullable=False, server_default=""),
        sa.Column(
            "created_by_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("quantity > 0", name="ck_inv_res_pos"),
    )
    op.create_index("ix_inventory_reservations_organization_id", "inventory_reservations", ["organization_id"])
    op.create_index("ix_inv_res_org_status", "inventory_reservations", ["organization_id", "status"])

    op.create_table(
        "inventory_reconciliations",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("reference_number", sa.String(length=48), nullable=False),
        sa.Column(
            "warehouse_id",
            sa.Uuid(),
            sa.ForeignKey("warehouses.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("reconciliation_date", sa.Date(), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="draft"),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column(
            "posted_by_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("posted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "reference_number", name="uq_inv_rec_org_ref"),
    )
    op.create_index("ix_inventory_reconciliations_organization_id", "inventory_reconciliations", ["organization_id"])

    op.create_table(
        "inventory_reconciliation_items",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "reconciliation_id",
            sa.Uuid(),
            sa.ForeignKey("inventory_reconciliations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "product_id",
            sa.Uuid(),
            sa.ForeignKey("erp_products.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("system_qty", sa.Numeric(14, 3), nullable=False),
        sa.Column("counted_qty", sa.Numeric(14, 3), nullable=False),
        sa.Column("variance_qty", sa.Numeric(14, 3), nullable=False),
        sa.Column("notes", sa.String(length=255), nullable=False, server_default=""),
    )
    op.create_index("ix_inventory_reconciliation_items_organization_id", "inventory_reconciliation_items", ["organization_id"])
    op.create_index("ix_inventory_reconciliation_items_reconciliation_id", "inventory_reconciliation_items", ["reconciliation_id"])

    op.create_table(
        "warehouse_transfers",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("transfer_number", sa.String(length=48), nullable=False),
        sa.Column(
            "source_warehouse_id",
            sa.Uuid(),
            sa.ForeignKey("warehouses.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "destination_warehouse_id",
            sa.Uuid(),
            sa.ForeignKey("warehouses.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="requested"),
        sa.Column(
            "requested_by_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "approved_by_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("dispatched_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "transfer_number", name="uq_wh_tr_org_num"),
    )
    op.create_index("ix_warehouse_transfers_organization_id", "warehouse_transfers", ["organization_id"])
    op.create_index("ix_wh_tr_org_status", "warehouse_transfers", ["organization_id", "status"])

    op.create_table(
        "warehouse_transfer_items",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "transfer_id",
            sa.Uuid(),
            sa.ForeignKey("warehouse_transfers.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "product_id",
            sa.Uuid(),
            sa.ForeignKey("erp_products.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("requested_qty", sa.Numeric(14, 3), nullable=False),
        sa.Column("dispatched_qty", sa.Numeric(14, 3), nullable=False, server_default="0.000"),
        sa.Column("received_qty", sa.Numeric(14, 3), nullable=False, server_default="0.000"),
        sa.Column("damaged_qty", sa.Numeric(14, 3), nullable=False, server_default="0.000"),
        sa.Column("discrepancy_qty", sa.Numeric(14, 3), nullable=False, server_default="0.000"),
        sa.Column("discrepancy_notes", sa.String(length=255), nullable=False, server_default=""),
        sa.CheckConstraint("requested_qty > 0", name="ck_wh_tr_item_pos"),
    )
    op.create_index("ix_warehouse_transfer_items_organization_id", "warehouse_transfer_items", ["organization_id"])
    op.create_index("ix_warehouse_transfer_items_transfer_id", "warehouse_transfer_items", ["transfer_id"])


def downgrade() -> None:
    op.drop_table("warehouse_transfer_items")
    op.drop_table("warehouse_transfers")
    op.drop_table("inventory_reconciliation_items")
    op.drop_table("inventory_reconciliations")
    op.drop_table("inventory_reservations")
    op.drop_table("warehouse_stock_levels")

    with op.batch_alter_table("erp_inventory_movements") as batch_op:
        batch_op.drop_constraint("fk_erp_inv_location", type_="foreignkey")
        batch_op.drop_constraint("fk_erp_inv_warehouse", type_="foreignkey")
        batch_op.drop_index("uq_erp_inv_org_idem")
        batch_op.drop_index("ix_erp_inventory_movements_warehouse_id")
        batch_op.drop_column("idempotency_key")
        batch_op.drop_column("source_module")
        batch_op.drop_column("unit_cost")
        batch_op.drop_column("balance_after")
        batch_op.drop_column("stock_bucket")
        batch_op.drop_column("location_id")
        batch_op.drop_column("warehouse_id")
        batch_op.alter_column(
            "movement_type",
            existing_type=sa.String(length=32),
            type_=sa.String(length=24),
            existing_nullable=False,
        )

    op.drop_table("warehouse_locations")
    op.drop_table("warehouse_zones")
    op.drop_table("warehouses")

    with op.batch_alter_table("erp_products") as batch_op:
        batch_op.drop_column("allow_negative_stock")
        batch_op.drop_column("valuation_method")
        batch_op.drop_column("reorder_quantity")
        batch_op.drop_column("reorder_point")
        batch_op.drop_column("max_stock_level")
        batch_op.drop_column("min_stock_level")
