"""ERP Core ORM models: departments, products/services, customers, vendors, sales, purchases."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from nbos.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, utc_now


class ERPDepartment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "erp_departments"
    __table_args__ = (
        UniqueConstraint("organization_id", "code", name="uq_erp_dept_org_code"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    cost_center: Mapped[str] = mapped_column(String(48), default="", nullable=False)
    parent_department_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("erp_departments.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    head_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class ERPProduct(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "erp_products"
    __table_args__ = (
        UniqueConstraint("organization_id", "sku", name="uq_erp_product_org_sku"),
        Index("ix_erp_products_org_type", "organization_id", "item_type"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    sku: Mapped[str] = mapped_column(String(64), nullable=False)
    name: Mapped[str] = mapped_column(String(180), nullable=False)
    item_type: Mapped[str] = mapped_column(String(24), default="product", nullable=False)
    category: Mapped[str] = mapped_column(String(80), default="General", nullable=False)
    unit: Mapped[str] = mapped_column(String(32), default="unit", nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    unit_price: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    cost_price: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    track_inventory: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    stock_quantity: Mapped[Decimal] = mapped_column(
        Numeric(14, 3), default=Decimal("0.000"), nullable=False
    )
    min_stock_level: Mapped[Decimal] = mapped_column(
        Numeric(14, 3), default=Decimal("0.000"), nullable=False
    )
    max_stock_level: Mapped[Decimal | None] = mapped_column(Numeric(14, 3), nullable=True)
    reorder_point: Mapped[Decimal] = mapped_column(
        Numeric(14, 3), default=Decimal("0.000"), nullable=False
    )
    reorder_quantity: Mapped[Decimal] = mapped_column(
        Numeric(14, 3), default=Decimal("0.000"), nullable=False
    )
    valuation_method: Mapped[str] = mapped_column(
        String(24), default="weighted_avg", nullable=False
    )
    allow_negative_stock: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class ERPInventoryMovement(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "erp_inventory_movements"
    __table_args__ = (
        Index("ix_erp_inv_org_product", "organization_id", "product_id"),
        Index(
            "uq_erp_inv_org_idem",
            "organization_id",
            "idempotency_key",
            unique=True,
        ),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("erp_products.id", ondelete="CASCADE"),
        nullable=False,
    )
    warehouse_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("warehouses.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    location_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("warehouse_locations.id", ondelete="SET NULL"),
        nullable=True,
    )
    movement_type: Mapped[str] = mapped_column(String(32), nullable=False)
    stock_bucket: Mapped[str] = mapped_column(
        String(24), default="available", nullable=False
    )
    quantity_delta: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    balance_after: Mapped[Decimal | None] = mapped_column(Numeric(14, 3), nullable=True)
    unit_cost: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True)
    source_module: Mapped[str] = mapped_column(String(32), default="erp_core", nullable=False)
    reference_type: Mapped[str] = mapped_column(String(48), default="manual", nullable=False)
    reference_id: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    idempotency_key: Mapped[str | None] = mapped_column(String(120), nullable=True)
    notes: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class ERPCustomer(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Canonical customer identity shared across ERP Sales, CRM conversion, and Finance."""

    __tablename__ = "erp_customers"
    __table_args__ = (
        UniqueConstraint(
            "organization_id", "customer_code", name="uq_erp_customer_org_code"
        ),
        Index("ix_erp_customers_org_email", "organization_id", "email"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    customer_code: Mapped[str] = mapped_column(String(48), nullable=False)
    name: Mapped[str] = mapped_column(String(180), nullable=False)
    email: Mapped[str] = mapped_column(String(320), default="", nullable=False)
    phone: Mapped[str] = mapped_column(String(48), default="", nullable=False)
    company_name: Mapped[str] = mapped_column(String(180), default="", nullable=False)
    billing_address: Mapped[str] = mapped_column(Text, default="", nullable=False)
    tax_id: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="active", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)


class ERPVendor(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "erp_vendors"
    __table_args__ = (
        UniqueConstraint("organization_id", "vendor_code", name="uq_erp_vendor_org_code"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    vendor_code: Mapped[str] = mapped_column(String(48), nullable=False)
    name: Mapped[str] = mapped_column(String(180), nullable=False)
    email: Mapped[str] = mapped_column(String(320), default="", nullable=False)
    phone: Mapped[str] = mapped_column(String(48), default="", nullable=False)
    category: Mapped[str] = mapped_column(String(80), default="General", nullable=False)
    payment_terms: Mapped[str] = mapped_column(String(64), default="Net 30", nullable=False)
    contact_name: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    website: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    tax_id: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    address: Mapped[str] = mapped_column(Text, default="", nullable=False)
    lead_time_days: Mapped[int] = mapped_column(default=7, nullable=False)
    supplier_tier: Mapped[str] = mapped_column(String(24), default="standard", nullable=False)
    rating: Mapped[Decimal | None] = mapped_column(Numeric(3, 2), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="active", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)


class ERPSaleRecord(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "erp_sales_records"
    __table_args__ = (
        UniqueConstraint("organization_id", "reference_number", name="uq_erp_sale_org_ref"),
        Index("ix_erp_sales_org_date", "organization_id", "sale_date"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    reference_number: Mapped[str] = mapped_column(String(48), nullable=False)
    customer_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("erp_customers.id", ondelete="RESTRICT"),
        nullable=False,
    )
    product_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("erp_products.id", ondelete="SET NULL"),
        nullable=True,
    )
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("erp_departments.id", ondelete="SET NULL"),
        nullable=True,
    )
    quantity: Mapped[Decimal] = mapped_column(
        Numeric(14, 3), default=Decimal("1.000"), nullable=False
    )
    unit_price: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    total_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    sale_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="confirmed", nullable=False)
    financial_status: Mapped[str] = mapped_column(
        String(24), default="unbilled", nullable=False
    )
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    customer: Mapped[ERPCustomer] = relationship()
    product: Mapped[ERPProduct | None] = relationship()
    department: Mapped[Any] = relationship(ERPDepartment)


class ERPPurchaseRecord(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "erp_purchase_records"
    __table_args__ = (
        UniqueConstraint(
            "organization_id", "reference_number", name="uq_erp_purchase_org_ref"
        ),
        Index("ix_erp_purchases_org_date", "organization_id", "purchase_date"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    reference_number: Mapped[str] = mapped_column(String(48), nullable=False)
    vendor_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("erp_vendors.id", ondelete="RESTRICT"),
        nullable=False,
    )
    product_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("erp_products.id", ondelete="SET NULL"),
        nullable=True,
    )
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("erp_departments.id", ondelete="SET NULL"),
        nullable=True,
    )
    quantity: Mapped[Decimal] = mapped_column(
        Numeric(14, 3), default=Decimal("1.000"), nullable=False
    )
    unit_cost: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    total_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    purchase_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="received", nullable=False)
    financial_status: Mapped[str] = mapped_column(
        String(24), default="unrecorded", nullable=False
    )
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    vendor: Mapped[ERPVendor] = relationship()
    product: Mapped[ERPProduct | None] = relationship()
    department: Mapped[Any] = relationship(ERPDepartment)
