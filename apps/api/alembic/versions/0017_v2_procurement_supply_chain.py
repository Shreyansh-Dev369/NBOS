"""NBOS V2 Procurement, Suppliers & Supply Chain schema.

Revision ID: 0017_v2_procurement_supply_chain
Revises: 0016_v2_inventory_warehouse
Create Date: 2026-12-20
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0017_v2_procurement_supply_chain"
down_revision: str | Sequence[str] | None = "0016_v2_inventory_warehouse"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("erp_vendors") as batch_op:
        batch_op.add_column(sa.Column("contact_name", sa.String(length=120), nullable=False, server_default=""))
        batch_op.add_column(sa.Column("website", sa.String(length=255), nullable=False, server_default=""))
        batch_op.add_column(sa.Column("tax_id", sa.String(length=64), nullable=False, server_default=""))
        batch_op.add_column(sa.Column("address", sa.Text(), nullable=False, server_default=""))
        batch_op.add_column(sa.Column("lead_time_days", sa.Integer(), nullable=False, server_default="7"))
        batch_op.add_column(sa.Column("supplier_tier", sa.String(length=24), nullable=False, server_default="standard"))
        batch_op.add_column(sa.Column("rating", sa.Numeric(3, 2), nullable=True))

    op.create_table(
        "supplier_documents",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("vendor_id", sa.Uuid(), sa.ForeignKey("erp_vendors.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("category", sa.String(length=48), nullable=False, server_default="contract"),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("mime_type", sa.String(length=120), nullable=False),
        sa.Column("file_size_bytes", sa.Integer(), nullable=False),
        sa.Column("sha256_hex", sa.String(length=64), nullable=False),
        sa.Column("storage_key", sa.String(length=255), nullable=False),
        sa.Column("uploaded_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_supplier_documents_organization_id", "supplier_documents", ["organization_id"])
    op.create_index("ix_supplier_documents_vendor_id", "supplier_documents", ["vendor_id"])

    op.create_table(
        "purchase_requests",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("pr_number", sa.String(length=48), nullable=False),
        sa.Column("title", sa.String(length=180), nullable=False),
        sa.Column("department_id", sa.Uuid(), sa.ForeignKey("erp_departments.id", ondelete="SET NULL"), nullable=True),
        sa.Column("requested_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("needed_by_date", sa.Date(), nullable=True),
        sa.Column("estimated_total", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("currency", sa.String(length=3), nullable=False, server_default="USD"),
        sa.Column("status", sa.String(length=28), nullable=False, server_default="draft"),
        sa.Column("approved_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("rejection_reason", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "pr_number", name="uq_pr_org_num"),
    )
    op.create_index("ix_purchase_requests_organization_id", "purchase_requests", ["organization_id"])
    op.create_index("ix_pr_org_status", "purchase_requests", ["organization_id", "status"])

    op.create_table(
        "purchase_request_items",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("purchase_request_id", sa.Uuid(), sa.ForeignKey("purchase_requests.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_id", sa.Uuid(), sa.ForeignKey("erp_products.id", ondelete="SET NULL"), nullable=True),
        sa.Column("description", sa.String(length=240), nullable=False),
        sa.Column("quantity", sa.Numeric(14, 3), nullable=False),
        sa.Column("estimated_unit_cost", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("line_total", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.CheckConstraint("quantity > 0", name="ck_pr_item_qty_pos"),
    )
    op.create_index("ix_purchase_request_items_organization_id", "purchase_request_items", ["organization_id"])
    op.create_index("ix_purchase_request_items_purchase_request_id", "purchase_request_items", ["purchase_request_id"])

    op.create_table(
        "rfqs",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("rfq_number", sa.String(length=48), nullable=False),
        sa.Column("title", sa.String(length=180), nullable=False),
        sa.Column("purchase_request_id", sa.Uuid(), sa.ForeignKey("purchase_requests.id", ondelete="SET NULL"), nullable=True),
        sa.Column("due_date", sa.Date(), nullable=True),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="open"),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "rfq_number", name="uq_rfq_org_num"),
    )
    op.create_index("ix_rfqs_organization_id", "rfqs", ["organization_id"])

    op.create_table(
        "rfq_items",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("rfq_id", sa.Uuid(), sa.ForeignKey("rfqs.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_id", sa.Uuid(), sa.ForeignKey("erp_products.id", ondelete="SET NULL"), nullable=True),
        sa.Column("description", sa.String(length=240), nullable=False),
        sa.Column("quantity", sa.Numeric(14, 3), nullable=False),
    )
    op.create_index("ix_rfq_items_organization_id", "rfq_items", ["organization_id"])
    op.create_index("ix_rfq_items_rfq_id", "rfq_items", ["rfq_id"])

    op.create_table(
        "supplier_quotations",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("rfq_id", sa.Uuid(), sa.ForeignKey("rfqs.id", ondelete="CASCADE"), nullable=False),
        sa.Column("vendor_id", sa.Uuid(), sa.ForeignKey("erp_vendors.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("quote_reference", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("currency", sa.String(length=3), nullable=False, server_default="USD"),
        sa.Column("total_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("valid_until", sa.Date(), nullable=True),
        sa.Column("lead_time_days", sa.Integer(), nullable=False, server_default="7"),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="submitted"),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_supplier_quotations_organization_id", "supplier_quotations", ["organization_id"])
    op.create_index("ix_supplier_quotations_rfq_id", "supplier_quotations", ["rfq_id"])

    op.create_table(
        "supplier_quotation_items",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("quotation_id", sa.Uuid(), sa.ForeignKey("supplier_quotations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_id", sa.Uuid(), sa.ForeignKey("erp_products.id", ondelete="SET NULL"), nullable=True),
        sa.Column("description", sa.String(length=240), nullable=False),
        sa.Column("quantity", sa.Numeric(14, 3), nullable=False),
        sa.Column("unit_cost", sa.Numeric(14, 2), nullable=False),
        sa.Column("line_total", sa.Numeric(14, 2), nullable=False),
    )
    op.create_index("ix_supplier_quotation_items_organization_id", "supplier_quotation_items", ["organization_id"])
    op.create_index("ix_supplier_quotation_items_quotation_id", "supplier_quotation_items", ["quotation_id"])

    op.create_table(
        "purchase_orders",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("po_number", sa.String(length=48), nullable=False),
        sa.Column("vendor_id", sa.Uuid(), sa.ForeignKey("erp_vendors.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("purchase_request_id", sa.Uuid(), sa.ForeignKey("purchase_requests.id", ondelete="SET NULL"), nullable=True),
        sa.Column("warehouse_id", sa.Uuid(), sa.ForeignKey("warehouses.id", ondelete="SET NULL"), nullable=True),
        sa.Column("order_date", sa.Date(), nullable=False),
        sa.Column("expected_delivery_date", sa.Date(), nullable=True),
        sa.Column("currency", sa.String(length=3), nullable=False, server_default="USD"),
        sa.Column("subtotal_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("tax_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("total_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("status", sa.String(length=28), nullable=False, server_default="draft"),
        sa.Column("approved_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "po_number", name="uq_po_org_num"),
    )
    op.create_index("ix_purchase_orders_organization_id", "purchase_orders", ["organization_id"])
    op.create_index("ix_po_org_status", "purchase_orders", ["organization_id", "status"])

    op.create_table(
        "purchase_order_items",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("purchase_order_id", sa.Uuid(), sa.ForeignKey("purchase_orders.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_id", sa.Uuid(), sa.ForeignKey("erp_products.id", ondelete="SET NULL"), nullable=True),
        sa.Column("description", sa.String(length=240), nullable=False),
        sa.Column("quantity", sa.Numeric(14, 3), nullable=False),
        sa.Column("received_qty", sa.Numeric(14, 3), nullable=False, server_default="0.000"),
        sa.Column("unit_cost", sa.Numeric(14, 2), nullable=False),
        sa.Column("tax_rate_percent", sa.Numeric(6, 2), nullable=False, server_default="0.00"),
        sa.Column("line_total", sa.Numeric(14, 2), nullable=False),
        sa.CheckConstraint("quantity > 0", name="ck_po_item_qty_pos"),
    )
    op.create_index("ix_purchase_order_items_organization_id", "purchase_order_items", ["organization_id"])
    op.create_index("ix_purchase_order_items_purchase_order_id", "purchase_order_items", ["purchase_order_id"])

    op.create_table(
        "goods_receipts",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("grn_number", sa.String(length=48), nullable=False),
        sa.Column("purchase_order_id", sa.Uuid(), sa.ForeignKey("purchase_orders.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("warehouse_id", sa.Uuid(), sa.ForeignKey("warehouses.id", ondelete="SET NULL"), nullable=True),
        sa.Column("received_date", sa.Date(), nullable=False),
        sa.Column("received_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "grn_number", name="uq_grn_org_num"),
    )
    op.create_index("ix_goods_receipts_organization_id", "goods_receipts", ["organization_id"])
    op.create_index("ix_goods_receipts_purchase_order_id", "goods_receipts", ["purchase_order_id"])

    op.create_table(
        "goods_receipt_items",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("goods_receipt_id", sa.Uuid(), sa.ForeignKey("goods_receipts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("po_item_id", sa.Uuid(), sa.ForeignKey("purchase_order_items.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("product_id", sa.Uuid(), sa.ForeignKey("erp_products.id", ondelete="SET NULL"), nullable=True),
        sa.Column("received_qty", sa.Numeric(14, 3), nullable=False),
        sa.Column("damaged_qty", sa.Numeric(14, 3), nullable=False, server_default="0.000"),
    )
    op.create_index("ix_goods_receipt_items_organization_id", "goods_receipt_items", ["organization_id"])
    op.create_index("ix_goods_receipt_items_goods_receipt_id", "goods_receipt_items", ["goods_receipt_id"])

    op.create_table(
        "supplier_invoices",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("invoice_number", sa.String(length=64), nullable=False),
        sa.Column("vendor_id", sa.Uuid(), sa.ForeignKey("erp_vendors.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("purchase_order_id", sa.Uuid(), sa.ForeignKey("purchase_orders.id", ondelete="SET NULL"), nullable=True),
        sa.Column("invoice_date", sa.Date(), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False, server_default="USD"),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="recorded"),
        sa.Column("finance_transaction_id", sa.Uuid(), sa.ForeignKey("finance_transactions.id", ondelete="SET NULL"), nullable=True),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "invoice_number", name="uq_sup_inv_org_num"),
    )
    op.create_index("ix_supplier_invoices_organization_id", "supplier_invoices", ["organization_id"])

    op.create_table(
        "purchase_returns",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("return_number", sa.String(length=48), nullable=False),
        sa.Column("purchase_order_id", sa.Uuid(), sa.ForeignKey("purchase_orders.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("vendor_id", sa.Uuid(), sa.ForeignKey("erp_vendors.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("warehouse_id", sa.Uuid(), sa.ForeignKey("warehouses.id", ondelete="SET NULL"), nullable=True),
        sa.Column("return_date", sa.Date(), nullable=False),
        sa.Column("reason", sa.String(length=255), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="processed"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "return_number", name="uq_pret_org_num"),
    )
    op.create_index("ix_purchase_returns_organization_id", "purchase_returns", ["organization_id"])

    op.create_table(
        "purchase_return_items",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("purchase_return_id", sa.Uuid(), sa.ForeignKey("purchase_returns.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_id", sa.Uuid(), sa.ForeignKey("erp_products.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("quantity", sa.Numeric(14, 3), nullable=False),
        sa.Column("notes", sa.String(length=255), nullable=False, server_default=""),
    )
    op.create_index("ix_purchase_return_items_organization_id", "purchase_return_items", ["organization_id"])
    op.create_index("ix_purchase_return_items_purchase_return_id", "purchase_return_items", ["purchase_return_id"])

    op.create_table(
        "supply_chain_shipments",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("shipment_ref", sa.String(length=48), nullable=False),
        sa.Column("purchase_order_id", sa.Uuid(), sa.ForeignKey("purchase_orders.id", ondelete="SET NULL"), nullable=True),
        sa.Column("carrier_name", sa.String(length=100), nullable=False, server_default=""),
        sa.Column("tracking_number", sa.String(length=100), nullable=False, server_default=""),
        sa.Column("tracking_source", sa.String(length=32), nullable=False, server_default="internal_manual"),
        sa.Column("status", sa.String(length=28), nullable=False, server_default="scheduled"),
        sa.Column("expected_date", sa.Date(), nullable=True),
        sa.Column("delivered_date", sa.Date(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "shipment_ref", name="uq_sc_ship_org_ref"),
    )
    op.create_index("ix_supply_chain_shipments_organization_id", "supply_chain_shipments", ["organization_id"])

    op.create_table(
        "supply_chain_exceptions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("exception_type", sa.String(length=32), nullable=False),
        sa.Column("severity", sa.String(length=16), nullable=False, server_default="medium"),
        sa.Column("title", sa.String(length=180), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("purchase_order_id", sa.Uuid(), sa.ForeignKey("purchase_orders.id", ondelete="SET NULL"), nullable=True),
        sa.Column("product_id", sa.Uuid(), sa.ForeignKey("erp_products.id", ondelete="SET NULL"), nullable=True),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="open"),
        sa.Column("resolution_notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_supply_chain_exceptions_organization_id", "supply_chain_exceptions", ["organization_id"])
    op.create_index("ix_sc_exc_org_status", "supply_chain_exceptions", ["organization_id", "status"])


def downgrade() -> None:
    op.drop_table("supply_chain_exceptions")
    op.drop_table("supply_chain_shipments")
    op.drop_table("purchase_return_items")
    op.drop_table("purchase_returns")
    op.drop_table("supplier_invoices")
    op.drop_table("goods_receipt_items")
    op.drop_table("goods_receipts")
    op.drop_table("purchase_order_items")
    op.drop_table("purchase_orders")
    op.drop_table("supplier_quotation_items")
    op.drop_table("supplier_quotations")
    op.drop_table("rfq_items")
    op.drop_table("rfqs")
    op.drop_table("purchase_request_items")
    op.drop_table("purchase_requests")
    op.drop_table("supplier_documents")

    with op.batch_alter_table("erp_vendors") as batch_op:
        batch_op.drop_column("rating")
        batch_op.drop_column("supplier_tier")
        batch_op.drop_column("lead_time_days")
        batch_op.drop_column("address")
        batch_op.drop_column("tax_id")
        batch_op.drop_column("website")
        batch_op.drop_column("contact_name")
