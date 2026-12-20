"""Pydantic schemas for NBOS V2 Procurement & Supply Chain modules."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field


class SupplierProfileUpdate(BaseModel):
    contact_name: str | None = Field(default=None, max_length=120)
    website: str | None = Field(default=None, max_length=255)
    tax_id: str | None = Field(default=None, max_length=64)
    address: str | None = Field(default=None, max_length=1000)
    lead_time_days: int | None = Field(default=None, ge=0, le=365)
    supplier_tier: Literal["preferred", "standard", "probation"] | None = None
    rating: Decimal | None = Field(default=None, ge=0, le=5)


class SupplierPerformanceRead(BaseModel):
    vendor_id: uuid.UUID
    vendor_code: str
    vendor_name: str
    category: str
    status: str
    supplier_tier: str
    lead_time_days: int
    contact_name: str
    email: str
    phone: str
    rating: Decimal | None
    total_purchase_orders: int
    received_purchase_orders: int
    delayed_purchase_orders: int
    total_spend: Decimal
    return_count: int


class SupplierDocumentRead(BaseModel):
    id: uuid.UUID
    vendor_id: uuid.UUID
    title: str
    category: str
    filename: str
    mime_type: str
    file_size_bytes: int
    sha256_hex: str
    created_at: datetime


class PRItemInput(BaseModel):
    product_id: uuid.UUID | None = None
    description: str = Field(min_length=2, max_length=240)
    quantity: Decimal = Field(gt=0)
    estimated_unit_cost: Decimal = Field(default=Decimal("0.00"), ge=0)


class PurchaseRequestCreate(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    department_id: uuid.UUID | None = None
    needed_by_date: date | None = None
    currency: str = Field(default="USD", min_length=3, max_length=3)
    notes: str = Field(default="", max_length=2000)
    items: list[PRItemInput] = Field(min_length=1)


class PRItemRead(BaseModel):
    id: uuid.UUID
    product_id: uuid.UUID | None
    description: str
    quantity: Decimal
    estimated_unit_cost: Decimal
    line_total: Decimal


class PurchaseRequestRead(BaseModel):
    id: uuid.UUID
    pr_number: str
    title: str
    department_id: uuid.UUID | None
    department_name: str | None
    needed_by_date: date | None
    estimated_total: Decimal
    currency: str
    status: str
    rejection_reason: str
    notes: str
    created_at: datetime
    items: list[PRItemRead]


class ApprovalDecisionRequest(BaseModel):
    decision: Literal["approve", "reject"]
    rejection_reason: str = Field(default="", max_length=255)


class RFQItemInput(BaseModel):
    product_id: uuid.UUID | None = None
    description: str = Field(min_length=2, max_length=240)
    quantity: Decimal = Field(gt=0)


class RFQCreate(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    purchase_request_id: uuid.UUID | None = None
    due_date: date | None = None
    notes: str = Field(default="", max_length=2000)
    items: list[RFQItemInput] = Field(min_length=1)


class RFQRead(BaseModel):
    id: uuid.UUID
    rfq_number: str
    title: str
    purchase_request_id: uuid.UUID | None
    due_date: date | None
    status: str
    notes: str
    created_at: datetime
    quotation_count: int = 0


class QuotationItemInput(BaseModel):
    product_id: uuid.UUID | None = None
    description: str = Field(min_length=2, max_length=240)
    quantity: Decimal = Field(gt=0)
    unit_cost: Decimal = Field(ge=0)


class SupplierQuotationCreate(BaseModel):
    rfq_id: uuid.UUID
    vendor_id: uuid.UUID
    quote_reference: str = Field(default="", max_length=64)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    valid_until: date | None = None
    lead_time_days: int = Field(default=7, ge=0, le=365)
    notes: str = Field(default="", max_length=2000)
    items: list[QuotationItemInput] = Field(min_length=1)


class SupplierQuotationRead(BaseModel):
    id: uuid.UUID
    rfq_id: uuid.UUID
    vendor_id: uuid.UUID
    vendor_name: str
    quote_reference: str
    currency: str
    total_amount: Decimal
    valid_until: date | None
    lead_time_days: int
    status: str
    notes: str
    created_at: datetime


class POItemInput(BaseModel):
    product_id: uuid.UUID | None = None
    description: str = Field(min_length=2, max_length=240)
    quantity: Decimal = Field(gt=0)
    unit_cost: Decimal = Field(ge=0)
    tax_rate_percent: Decimal = Field(default=Decimal("0.00"), ge=0, le=100)


class PurchaseOrderCreate(BaseModel):
    vendor_id: uuid.UUID
    purchase_request_id: uuid.UUID | None = None
    warehouse_id: uuid.UUID | None = None
    order_date: date | None = None
    expected_delivery_date: date | None = None
    currency: str = Field(default="USD", min_length=3, max_length=3)
    notes: str = Field(default="", max_length=2000)
    items: list[POItemInput] = Field(min_length=1)


class POItemRead(BaseModel):
    id: uuid.UUID
    product_id: uuid.UUID | None
    product_sku: str | None
    description: str
    quantity: Decimal
    received_qty: Decimal
    unit_cost: Decimal
    tax_rate_percent: Decimal
    line_total: Decimal


class PurchaseOrderRead(BaseModel):
    id: uuid.UUID
    po_number: str
    vendor_id: uuid.UUID
    vendor_name: str
    purchase_request_id: uuid.UUID | None
    warehouse_id: uuid.UUID | None
    warehouse_name: str | None
    order_date: date
    expected_delivery_date: date | None
    currency: str
    subtotal_amount: Decimal
    tax_amount: Decimal
    total_amount: Decimal
    status: str
    notes: str
    approved_at: datetime | None
    created_at: datetime
    items: list[POItemRead]


class GRNItemInput(BaseModel):
    po_item_id: uuid.UUID
    received_qty: Decimal = Field(ge=0)
    damaged_qty: Decimal = Field(default=Decimal("0.000"), ge=0)


class GoodsReceiptCreate(BaseModel):
    purchase_order_id: uuid.UUID
    warehouse_id: uuid.UUID | None = None
    received_date: date | None = None
    notes: str = Field(default="", max_length=2000)
    items: list[GRNItemInput] = Field(min_length=1)


class GoodsReceiptRead(BaseModel):
    id: uuid.UUID
    grn_number: str
    purchase_order_id: uuid.UUID
    po_number: str
    warehouse_id: uuid.UUID | None
    received_date: date
    notes: str
    created_at: datetime


class SupplierInvoiceCreate(BaseModel):
    invoice_number: str = Field(min_length=2, max_length=64)
    vendor_id: uuid.UUID
    purchase_order_id: uuid.UUID | None = None
    invoice_date: date
    due_date: date
    currency: str = Field(default="USD", min_length=3, max_length=3)
    amount: Decimal = Field(gt=0)
    notes: str = Field(default="", max_length=2000)


class SupplierInvoiceRead(BaseModel):
    id: uuid.UUID
    invoice_number: str
    vendor_id: uuid.UUID
    vendor_name: str
    purchase_order_id: uuid.UUID | None
    po_number: str | None
    invoice_date: date
    due_date: date
    currency: str
    amount: Decimal
    status: str
    finance_transaction_id: uuid.UUID | None
    notes: str
    created_at: datetime


class PurchaseReturnItemInput(BaseModel):
    product_id: uuid.UUID
    quantity: Decimal = Field(gt=0)
    notes: str = Field(default="", max_length=255)


class PurchaseReturnCreate(BaseModel):
    purchase_order_id: uuid.UUID
    warehouse_id: uuid.UUID | None = None
    return_date: date | None = None
    reason: str = Field(min_length=2, max_length=255)
    items: list[PurchaseReturnItemInput] = Field(min_length=1)


class PurchaseReturnRead(BaseModel):
    id: uuid.UUID
    return_number: str
    purchase_order_id: uuid.UUID
    po_number: str
    vendor_id: uuid.UUID
    vendor_name: str
    return_date: date
    reason: str
    status: str
    created_at: datetime


class SupplyChainShipmentCreate(BaseModel):
    purchase_order_id: uuid.UUID | None = None
    carrier_name: str = Field(default="", max_length=100)
    tracking_number: str = Field(default="", max_length=100)
    status: Literal["scheduled", "in_transit", "delayed", "delivered", "exception"] = "scheduled"
    expected_date: date | None = None
    notes: str = Field(default="", max_length=2000)


class SupplyChainShipmentUpdate(BaseModel):
    status: Literal["scheduled", "in_transit", "delayed", "delivered", "exception"]
    delivered_date: date | None = None
    notes: str | None = Field(default=None, max_length=2000)


class SupplyChainShipmentRead(BaseModel):
    id: uuid.UUID
    shipment_ref: str
    purchase_order_id: uuid.UUID | None
    po_number: str | None
    carrier_name: str
    tracking_number: str
    tracking_source: str
    status: str
    expected_date: date | None
    delivered_date: date | None
    notes: str
    created_at: datetime


class SupplyChainExceptionCreate(BaseModel):
    exception_type: Literal[
        "delay", "shortage", "quality_issue", "transfer_discrepancy", "stockout_risk"
    ]
    severity: Literal["low", "medium", "high", "critical"] = "medium"
    title: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=2000)
    purchase_order_id: uuid.UUID | None = None
    product_id: uuid.UUID | None = None


class SupplyChainExceptionResolve(BaseModel):
    status: Literal["investigating", "resolved"]
    resolution_notes: str = Field(default="", max_length=2000)


class SupplyChainExceptionRead(BaseModel):
    id: uuid.UUID
    exception_type: str
    severity: str
    title: str
    description: str
    purchase_order_id: uuid.UUID | None
    product_id: uuid.UUID | None
    status: str
    resolution_notes: str
    resolved_at: datetime | None
    created_at: datetime


class SupplyChainOverviewRead(BaseModel):
    open_purchase_orders: int
    delayed_purchase_orders: int
    incoming_units_on_order: Decimal
    in_transit_shipments: int
    low_stock_skus: int
    active_warehouse_transfers: int
    open_exceptions: int
    tracking_disclaimer: str
