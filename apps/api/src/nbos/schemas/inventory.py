"""Pydantic schemas for NBOS V2 Inventory & Warehouse modules."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

MovementType = Literal[
    "opening_stock",
    "purchase_receipt",
    "sales_deduction",
    "warehouse_transfer",
    "manual_adjustment",
    "reservation",
    "reservation_release",
    "return",
    "damaged",
]


class InventoryProductPolicyUpdate(BaseModel):
    min_stock_level: Decimal | None = Field(default=None, ge=0)
    max_stock_level: Decimal | None = Field(default=None, ge=0)
    reorder_point: Decimal | None = Field(default=None, ge=0)
    reorder_quantity: Decimal | None = Field(default=None, ge=0)
    valuation_method: Literal["weighted_avg", "standard_cost"] | None = None
    allow_negative_stock: bool | None = None
    track_inventory: bool | None = None


class InventoryMovementCreate(BaseModel):
    product_id: uuid.UUID
    warehouse_id: uuid.UUID | None = None
    location_id: uuid.UUID | None = None
    movement_type: MovementType
    quantity_delta: Decimal
    unit_cost: Decimal | None = Field(default=None, ge=0)
    reference_type: str = Field(default="manual", max_length=48)
    reference_id: str = Field(default="", max_length=64)
    idempotency_key: str | None = Field(default=None, max_length=120)
    notes: str = Field(default="", max_length=255)


class InventoryMovementV2Read(BaseModel):
    id: uuid.UUID
    product_id: uuid.UUID
    product_sku: str
    product_name: str
    warehouse_id: uuid.UUID | None
    warehouse_name: str | None
    movement_type: str
    stock_bucket: str
    quantity_delta: Decimal
    balance_after: Decimal | None
    unit_cost: Decimal | None
    source_module: str
    reference_type: str
    reference_id: str
    notes: str
    created_at: datetime


class InventoryItemHealthRead(BaseModel):
    product_id: uuid.UUID
    sku: str
    name: str
    category: str
    unit: str
    track_inventory: bool
    on_hand_qty: Decimal
    reserved_qty: Decimal
    damaged_qty: Decimal
    in_transit_qty: Decimal
    available_qty: Decimal
    min_stock_level: Decimal
    max_stock_level: Decimal | None
    reorder_point: Decimal
    reorder_quantity: Decimal
    valuation_method: str
    allow_negative_stock: bool
    unit_cost: Decimal | None
    stock_value: Decimal | None
    below_reorder: bool


class InventoryReservationCreate(BaseModel):
    product_id: uuid.UUID
    warehouse_id: uuid.UUID
    quantity: Decimal = Field(gt=0)
    reference_type: str = Field(default="sale_order", max_length=48)
    reference_id: str = Field(default="", max_length=64)
    notes: str = Field(default="", max_length=255)


class InventoryReservationRead(BaseModel):
    id: uuid.UUID
    product_id: uuid.UUID
    product_sku: str
    product_name: str
    warehouse_id: uuid.UUID
    warehouse_name: str
    quantity: Decimal
    reference_type: str
    reference_id: str
    status: str
    notes: str
    created_at: datetime


class ReconciliationItemInput(BaseModel):
    product_id: uuid.UUID
    counted_qty: Decimal = Field(ge=0)
    notes: str = Field(default="", max_length=255)


class InventoryReconciliationCreate(BaseModel):
    warehouse_id: uuid.UUID
    reconciliation_date: date | None = None
    notes: str = Field(default="", max_length=2000)
    items: list[ReconciliationItemInput] = Field(min_length=1)


class InventoryReconciliationItemRead(BaseModel):
    id: uuid.UUID
    product_id: uuid.UUID
    product_sku: str
    product_name: str
    system_qty: Decimal
    counted_qty: Decimal
    variance_qty: Decimal
    notes: str


class InventoryReconciliationRead(BaseModel):
    id: uuid.UUID
    reference_number: str
    warehouse_id: uuid.UUID
    warehouse_name: str
    reconciliation_date: date
    status: str
    notes: str
    posted_at: datetime | None
    created_at: datetime
    items: list[InventoryReconciliationItemRead]


class InventorySummaryRead(BaseModel):
    tracked_skus: int
    total_on_hand_units: Decimal
    total_reserved_units: Decimal
    total_damaged_units: Decimal
    total_available_units: Decimal
    low_stock_count: int
    active_reservations: int
    estimated_stock_value: Decimal | None


class WarehouseCreate(BaseModel):
    code: str = Field(min_length=2, max_length=32)
    name: str = Field(min_length=2, max_length=140)
    warehouse_type: Literal["fulfillment", "raw_material", "retail", "staging"] = "fulfillment"
    address: str = Field(default="", max_length=1000)
    city: str = Field(default="", max_length=80)
    country: str = Field(default="", max_length=80)
    is_default: bool = False


class WarehouseRead(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    warehouse_type: str
    address: str
    city: str
    country: str
    is_default: bool
    is_active: bool
    created_at: datetime


class WarehouseZoneCreate(BaseModel):
    code: str = Field(min_length=1, max_length=32)
    name: str = Field(min_length=2, max_length=100)
    zone_type: Literal["ambient", "cold", "picking", "staging", "quarantine"] = "ambient"


class WarehouseZoneRead(BaseModel):
    id: uuid.UUID
    warehouse_id: uuid.UUID
    code: str
    name: str
    zone_type: str


class WarehouseLocationCreate(BaseModel):
    zone_id: uuid.UUID | None = None
    code: str = Field(min_length=1, max_length=48)
    aisle: str = Field(default="", max_length=24)
    rack: str = Field(default="", max_length=24)
    bin_label: str = Field(default="", max_length=32)


class WarehouseLocationRead(BaseModel):
    id: uuid.UUID
    warehouse_id: uuid.UUID
    zone_id: uuid.UUID | None
    code: str
    aisle: str
    rack: str
    bin_label: str
    is_active: bool


class WarehouseStockLevelRead(BaseModel):
    id: uuid.UUID
    warehouse_id: uuid.UUID
    warehouse_code: str
    warehouse_name: str
    product_id: uuid.UUID
    product_sku: str
    product_name: str
    on_hand_qty: Decimal
    reserved_qty: Decimal
    damaged_qty: Decimal
    in_transit_qty: Decimal
    available_qty: Decimal
    avg_unit_cost: Decimal | None


class TransferItemInput(BaseModel):
    product_id: uuid.UUID
    requested_qty: Decimal = Field(gt=0)


class WarehouseTransferCreate(BaseModel):
    source_warehouse_id: uuid.UUID
    destination_warehouse_id: uuid.UUID
    notes: str = Field(default="", max_length=2000)
    items: list[TransferItemInput] = Field(min_length=1)


class TransferReceiveItemInput(BaseModel):
    item_id: uuid.UUID
    received_qty: Decimal = Field(ge=0)
    damaged_qty: Decimal = Field(default=Decimal("0.000"), ge=0)
    discrepancy_notes: str = Field(default="", max_length=255)


class WarehouseTransferReceiveRequest(BaseModel):
    items: list[TransferReceiveItemInput] = Field(min_length=1)


class WarehouseTransferItemRead(BaseModel):
    id: uuid.UUID
    product_id: uuid.UUID
    product_sku: str
    product_name: str
    requested_qty: Decimal
    dispatched_qty: Decimal
    received_qty: Decimal
    damaged_qty: Decimal
    discrepancy_qty: Decimal
    discrepancy_notes: str


class WarehouseTransferRead(BaseModel):
    id: uuid.UUID
    transfer_number: str
    source_warehouse_id: uuid.UUID
    source_warehouse_name: str
    destination_warehouse_id: uuid.UUID
    destination_warehouse_name: str
    status: str
    dispatched_at: datetime | None
    received_at: datetime | None
    completed_at: datetime | None
    notes: str
    created_at: datetime
    items: list[WarehouseTransferItemRead]
