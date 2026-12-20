"""Inventory and multi-warehouse ORM models."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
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

from nbos.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Warehouse(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "warehouses"
    __table_args__ = (
        UniqueConstraint("organization_id", "code", name="uq_wh_org_code"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    name: Mapped[str] = mapped_column(String(140), nullable=False)
    warehouse_type: Mapped[str] = mapped_column(
        String(32), default="fulfillment", nullable=False
    )  # fulfillment | raw_material | retail | staging
    address: Mapped[str] = mapped_column(Text, default="", nullable=False)
    city: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    country: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    manager_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    is_default: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class WarehouseZone(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "warehouse_zones"
    __table_args__ = (
        UniqueConstraint("warehouse_id", "code", name="uq_wh_zone_code"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    warehouse_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("warehouses.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    zone_type: Mapped[str] = mapped_column(
        String(32), default="ambient", nullable=False
    )  # ambient | cold | picking | staging | quarantine


class WarehouseLocation(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "warehouse_locations"
    __table_args__ = (
        UniqueConstraint("warehouse_id", "code", name="uq_wh_loc_code"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    warehouse_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("warehouses.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    zone_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("warehouse_zones.id", ondelete="SET NULL"),
        nullable=True,
    )
    code: Mapped[str] = mapped_column(String(48), nullable=False)
    aisle: Mapped[str] = mapped_column(String(24), default="", nullable=False)
    rack: Mapped[str] = mapped_column(String(24), default="", nullable=False)
    bin_label: Mapped[str] = mapped_column(String(32), default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class WarehouseStockLevel(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Per-warehouse stock balance; available = on_hand_qty - reserved_qty - damaged_qty."""

    __tablename__ = "warehouse_stock_levels"
    __table_args__ = (
        UniqueConstraint(
            "organization_id",
            "warehouse_id",
            "product_id",
            name="uq_wh_stock_org_wh_prod",
        ),
        Index("ix_wh_stock_org_prod", "organization_id", "product_id"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    warehouse_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("warehouses.id", ondelete="CASCADE"),
        nullable=False,
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("erp_products.id", ondelete="CASCADE"),
        nullable=False,
    )
    on_hand_qty: Mapped[Decimal] = mapped_column(
        Numeric(14, 3), default=Decimal("0.000"), nullable=False
    )
    reserved_qty: Mapped[Decimal] = mapped_column(
        Numeric(14, 3), default=Decimal("0.000"), nullable=False
    )
    damaged_qty: Mapped[Decimal] = mapped_column(
        Numeric(14, 3), default=Decimal("0.000"), nullable=False
    )
    in_transit_qty: Mapped[Decimal] = mapped_column(
        Numeric(14, 3), default=Decimal("0.000"), nullable=False
    )
    avg_unit_cost: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )

    warehouse: Mapped[Warehouse] = relationship()
    product: Mapped[Any] = relationship("ERPProduct")


class InventoryReservation(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "inventory_reservations"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="ck_inv_res_pos"),
        Index("ix_inv_res_org_status", "organization_id", "status"),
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
    warehouse_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("warehouses.id", ondelete="CASCADE"),
        nullable=False,
    )
    quantity: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    reference_type: Mapped[str] = mapped_column(String(48), default="sale_order", nullable=False)
    reference_id: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    status: Mapped[str] = mapped_column(
        String(24), default="active", nullable=False
    )  # active | released | fulfilled
    notes: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    product: Mapped[Any] = relationship("ERPProduct")
    warehouse: Mapped[Warehouse] = relationship()


class InventoryReconciliation(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "inventory_reconciliations"
    __table_args__ = (
        UniqueConstraint("organization_id", "reference_number", name="uq_inv_rec_org_ref"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    reference_number: Mapped[str] = mapped_column(String(48), nullable=False)
    warehouse_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("warehouses.id", ondelete="RESTRICT"),
        nullable=False,
    )
    reconciliation_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(
        String(24), default="draft", nullable=False
    )  # draft | posted
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    posted_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    posted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    warehouse: Mapped[Warehouse] = relationship()
    items: Mapped[list[InventoryReconciliationItem]] = relationship(
        back_populates="reconciliation", cascade="all, delete-orphan"
    )


class InventoryReconciliationItem(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "inventory_reconciliation_items"

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    reconciliation_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("inventory_reconciliations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("erp_products.id", ondelete="RESTRICT"),
        nullable=False,
    )
    system_qty: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    counted_qty: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    variance_qty: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    notes: Mapped[str] = mapped_column(String(255), default="", nullable=False)

    reconciliation: Mapped[InventoryReconciliation] = relationship(back_populates="items")
    product: Mapped[Any] = relationship("ERPProduct")


class WarehouseTransfer(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Strict transfer lifecycle: requested -> approved -> dispatched -> received -> completed."""

    __tablename__ = "warehouse_transfers"
    __table_args__ = (
        UniqueConstraint("organization_id", "transfer_number", name="uq_wh_tr_org_num"),
        Index("ix_wh_tr_org_status", "organization_id", "status"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    transfer_number: Mapped[str] = mapped_column(String(48), nullable=False)
    source_warehouse_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("warehouses.id", ondelete="RESTRICT"),
        nullable=False,
    )
    destination_warehouse_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("warehouses.id", ondelete="RESTRICT"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(
        String(24), default="requested", nullable=False
    )  # requested | approved | dispatched | received | completed | cancelled
    requested_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    approved_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    dispatched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)

    source_warehouse: Mapped[Warehouse] = relationship(foreign_keys=[source_warehouse_id])
    destination_warehouse: Mapped[Warehouse] = relationship(
        foreign_keys=[destination_warehouse_id]
    )
    items: Mapped[list[WarehouseTransferItem]] = relationship(
        back_populates="transfer", cascade="all, delete-orphan"
    )


class WarehouseTransferItem(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "warehouse_transfer_items"
    __table_args__ = (
        CheckConstraint("requested_qty > 0", name="ck_wh_tr_item_pos"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    transfer_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("warehouse_transfers.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("erp_products.id", ondelete="RESTRICT"),
        nullable=False,
    )
    requested_qty: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    dispatched_qty: Mapped[Decimal] = mapped_column(
        Numeric(14, 3), default=Decimal("0.000"), nullable=False
    )
    received_qty: Mapped[Decimal] = mapped_column(
        Numeric(14, 3), default=Decimal("0.000"), nullable=False
    )
    damaged_qty: Mapped[Decimal] = mapped_column(
        Numeric(14, 3), default=Decimal("0.000"), nullable=False
    )
    discrepancy_qty: Mapped[Decimal] = mapped_column(
        Numeric(14, 3), default=Decimal("0.000"), nullable=False
    )
    discrepancy_notes: Mapped[str] = mapped_column(String(255), default="", nullable=False)

    transfer: Mapped[WarehouseTransfer] = relationship(back_populates="items")
    product: Mapped[Any] = relationship("ERPProduct")
