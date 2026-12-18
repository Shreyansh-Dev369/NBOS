"""ERP Core Pydantic request/response schemas with Decimal monetary accuracy."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from nbos.schemas.crm import CRMInteractionRead


class ERPDepartmentCreate(BaseModel):
    code: str = Field(min_length=2, max_length=32, pattern=r"^[A-Z0-9_-]+$")
    name: str = Field(min_length=2, max_length=120)
    head_user_id: uuid.UUID | None = None


class ERPDepartmentRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    code: str
    name: str
    head_user_id: uuid.UUID | None
    is_active: bool
    created_at: datetime


class ERPProductCreate(BaseModel):
    sku: str = Field(min_length=2, max_length=64)
    name: str = Field(min_length=2, max_length=180)
    item_type: Literal["product", "service"] = "product"
    category: str = Field(default="General", min_length=1, max_length=80)
    unit: str = Field(default="unit", min_length=1, max_length=32)
    description: str = Field(default="", max_length=2000)
    unit_price: Decimal = Field(ge=Decimal("0.00"), max_digits=14, decimal_places=2)
    cost_price: Decimal | None = Field(
        default=None, ge=Decimal("0.00"), max_digits=14, decimal_places=2
    )
    currency: str = Field(default="USD", pattern=r"^[A-Z]{3}$")
    track_inventory: bool = False
    stock_quantity: Decimal = Field(
        default=Decimal("0.000"), ge=Decimal("0.000"), max_digits=14, decimal_places=3
    )


class ERPProductUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=180)
    category: str | None = Field(default=None, min_length=1, max_length=80)
    unit: str | None = Field(default=None, min_length=1, max_length=32)
    description: str | None = Field(default=None, max_length=2000)
    unit_price: Decimal | None = Field(
        default=None, ge=Decimal("0.00"), max_digits=14, decimal_places=2
    )
    cost_price: Decimal | None = Field(
        default=None, ge=Decimal("0.00"), max_digits=14, decimal_places=2
    )
    is_active: bool | None = None


class ERPStockAdjustmentCreate(BaseModel):
    quantity_delta: Decimal = Field(max_digits=14, decimal_places=3)
    notes: str = Field(min_length=2, max_length=255)


class ERPInventoryMovementRead(BaseModel):
    id: uuid.UUID
    product_id: uuid.UUID
    movement_type: str
    quantity_delta: Decimal
    reference_type: str
    reference_id: str
    notes: str
    created_at: datetime


class ERPProductRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    sku: str
    name: str
    item_type: str
    category: str
    unit: str = "unit"
    description: str
    unit_price: Decimal
    cost_price: Decimal | None = None
    currency: str
    track_inventory: bool
    stock_quantity: Decimal
    is_active: bool
    created_at: datetime
    updated_at: datetime


class ERPCustomerCreate(BaseModel):
    customer_code: str | None = Field(default=None, min_length=2, max_length=48)
    name: str = Field(min_length=2, max_length=180)
    email: str = Field(default="", max_length=320)
    phone: str = Field(default="", max_length=48)
    company_name: str = Field(default="", max_length=180)
    billing_address: str = Field(default="", max_length=2000)
    tax_id: str = Field(default="", max_length=64)
    notes: str = Field(default="", max_length=2000)


class ERPCustomerUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=180)
    email: str | None = Field(default=None, max_length=320)
    phone: str | None = Field(default=None, max_length=48)
    company_name: str | None = Field(default=None, max_length=180)
    billing_address: str | None = Field(default=None, max_length=2000)
    tax_id: str | None = Field(default=None, max_length=64)
    status: Literal["active", "inactive"] | None = None
    notes: str | None = Field(default=None, max_length=2000)


class ERPCustomerRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    customer_code: str
    name: str
    email: str
    phone: str
    company_name: str
    billing_address: str
    tax_id: str
    status: str
    notes: str
    created_at: datetime
    updated_at: datetime


class ERPVendorCreate(BaseModel):
    vendor_code: str | None = Field(default=None, min_length=2, max_length=48)
    name: str = Field(min_length=2, max_length=180)
    email: str = Field(default="", max_length=320)
    phone: str = Field(default="", max_length=48)
    category: str = Field(default="General", max_length=80)
    payment_terms: str = Field(default="Net 30", max_length=64)
    notes: str = Field(default="", max_length=2000)


class ERPVendorUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=180)
    email: str | None = Field(default=None, max_length=320)
    phone: str | None = Field(default=None, max_length=48)
    category: str | None = Field(default=None, max_length=80)
    payment_terms: str | None = Field(default=None, max_length=64)
    status: Literal["active", "inactive"] | None = None
    notes: str | None = Field(default=None, max_length=2000)


class ERPVendorRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    vendor_code: str
    name: str
    email: str
    phone: str
    category: str
    payment_terms: str
    status: str
    notes: str
    created_at: datetime
    updated_at: datetime


class ERPSaleCreate(BaseModel):
    reference_number: str | None = Field(default=None, min_length=2, max_length=48)
    customer_id: uuid.UUID
    product_id: uuid.UUID | None = None
    department_id: uuid.UUID | None = None
    quantity: Decimal = Field(gt=Decimal("0"), max_digits=14, decimal_places=3)
    unit_price: Decimal = Field(ge=Decimal("0.00"), max_digits=14, decimal_places=2)
    sale_date: date
    status: Literal["draft", "confirmed"] = "confirmed"
    notes: str = Field(default="", max_length=2000)


class ERPSaleUpdate(BaseModel):
    status: Literal["draft", "confirmed", "fulfilled", "cancelled"] | None = None
    notes: str | None = Field(default=None, max_length=2000)


class ERPSaleRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    reference_number: str
    customer_id: uuid.UUID
    customer_name: str
    product_id: uuid.UUID | None
    product_name: str | None
    department_id: uuid.UUID | None
    quantity: Decimal
    unit_price: Decimal
    total_amount: Decimal
    sale_date: date
    status: str
    financial_status: str
    notes: str
    created_at: datetime


class ERPLinkedProjectRead(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    status: str
    priority: str
    progress_percent: int
    target_end_date: date | None = None


class ERPSaleDetailRead(ERPSaleRead):
    linked_projects: list[ERPLinkedProjectRead] = Field(default_factory=list)


class ERPPurchaseCreate(BaseModel):
    reference_number: str | None = Field(default=None, min_length=2, max_length=48)
    vendor_id: uuid.UUID
    product_id: uuid.UUID | None = None
    department_id: uuid.UUID | None = None
    quantity: Decimal = Field(gt=Decimal("0"), max_digits=14, decimal_places=3)
    unit_cost: Decimal = Field(ge=Decimal("0.00"), max_digits=14, decimal_places=2)
    purchase_date: date
    status: Literal["draft", "received"] = "received"
    notes: str = Field(default="", max_length=2000)


class ERPPurchaseUpdate(BaseModel):
    status: Literal["draft", "received", "cancelled"] | None = None
    notes: str | None = Field(default=None, max_length=2000)


class ERPPurchaseRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    reference_number: str
    vendor_id: uuid.UUID
    vendor_name: str
    product_id: uuid.UUID | None
    product_name: str | None
    department_id: uuid.UUID | None
    quantity: Decimal
    unit_cost: Decimal
    total_amount: Decimal
    purchase_date: date
    status: str
    financial_status: str
    notes: str
    created_at: datetime


class ERPProductDetailRead(ERPProductRead):
    movements: list[ERPInventoryMovementRead]
    recent_sales: list[ERPSaleRead]


class ERPVendorDetailRead(ERPVendorRead):
    purchases: list[ERPPurchaseRead]


class ERPCustomerLinkedInvoiceRead(BaseModel):
    id: uuid.UUID
    invoice_number: str
    issue_date: date
    due_date: date
    currency: str
    status: str
    total_amount: Decimal
    amount_paid: Decimal
    balance_due: Decimal


class ERPCustomerLinkedPaymentRead(BaseModel):
    id: uuid.UUID
    invoice_id: uuid.UUID
    invoice_number: str
    amount: Decimal
    currency: str
    payment_date: date
    method: str
    reference: str


class ERPCustomerLinkedContactRead(BaseModel):
    id: uuid.UUID
    full_name: str
    email: str
    phone: str
    job_title: str
    company_id: uuid.UUID | None
    company_name: str | None


class ERPCustomerLinkedDealRead(BaseModel):
    id: uuid.UUID
    title: str
    stage_name: str
    status: str
    value_amount: Decimal
    currency: str


class ERPCustomerDetailRead(ERPCustomerRead):
    sales: list[ERPSaleRead]
    total_sales_amount: Decimal
    invoices: list[ERPCustomerLinkedInvoiceRead] = Field(default_factory=list)
    payments: list[ERPCustomerLinkedPaymentRead] = Field(default_factory=list)
    total_invoiced: Decimal | None = None
    total_paid: Decimal | None = None
    outstanding_balance: Decimal | None = None
    crm_contacts: list[ERPCustomerLinkedContactRead] = Field(default_factory=list)
    crm_deals: list[ERPCustomerLinkedDealRead] = Field(default_factory=list)
    crm_interactions: list[CRMInteractionRead] = Field(default_factory=list)
    projects: list[ERPLinkedProjectRead] = Field(default_factory=list)


class ERPOverviewSummary(BaseModel):
    products_count: int
    customers_count: int
    vendors_count: int
    sales_count: int
    sales_total: Decimal
    purchases_count: int
    purchases_total: Decimal
    active_products_count: int = 0
    active_customers_count: int = 0
    unbilled_sales_count: int = 0
    draft_sales_count: int = 0
