"""Finance Pydantic schemas enforcing Decimal monetary precision."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field


class FinanceCategoryCreate(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    kind: Literal["income", "expense"]


class FinanceCategoryRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    name: str
    kind: str
    is_system: bool


class FinanceTransactionCreate(BaseModel):
    kind: Literal["income", "expense"]
    category_id: uuid.UUID | None = None
    amount: Decimal = Field(gt=Decimal("0.00"), max_digits=14, decimal_places=2)
    currency: str = Field(default="USD", pattern=r"^[A-Z]{3}$")
    transaction_date: date
    description: str = Field(min_length=2, max_length=255)
    customer_id: uuid.UUID | None = None
    vendor_id: uuid.UUID | None = None
    erp_sale_id: uuid.UUID | None = None
    erp_purchase_id: uuid.UUID | None = None


class FinanceTransactionUpdate(BaseModel):
    category_id: uuid.UUID | None = None
    amount: Decimal | None = Field(
        default=None, gt=Decimal("0.00"), max_digits=14, decimal_places=2
    )
    transaction_date: date | None = None
    description: str | None = Field(default=None, min_length=2, max_length=255)


class FinanceTransactionRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    kind: str
    category_id: uuid.UUID | None
    category_name: str | None
    amount: Decimal
    currency: str
    transaction_date: date
    description: str
    customer_id: uuid.UUID | None
    customer_name: str | None
    vendor_id: uuid.UUID | None
    vendor_name: str | None
    invoice_id: uuid.UUID | None
    created_at: datetime


class FinanceInvoiceItemCreate(BaseModel):
    product_id: uuid.UUID | None = None
    description: str = Field(min_length=1, max_length=240)
    quantity: Decimal = Field(gt=Decimal("0"), max_digits=14, decimal_places=3)
    unit_price: Decimal = Field(ge=Decimal("0.00"), max_digits=14, decimal_places=2)
    tax_rate_percent: Decimal = Field(
        default=Decimal("0.00"),
        ge=Decimal("0.00"),
        le=Decimal("100.00"),
        max_digits=6,
        decimal_places=2,
    )


class FinanceInvoiceItemRead(BaseModel):
    id: uuid.UUID
    product_id: uuid.UUID | None
    description: str
    quantity: Decimal
    unit_price: Decimal
    tax_rate_percent: Decimal
    line_subtotal: Decimal
    line_tax: Decimal
    line_total: Decimal


class FinanceInvoiceCreate(BaseModel):
    customer_id: uuid.UUID
    erp_sale_id: uuid.UUID | None = None
    issue_date: date
    due_date: date
    currency: str = Field(default="USD", pattern=r"^[A-Z]{3}$")
    status: Literal["draft", "issued"] = "issued"
    payment_terms: str = Field(default="Net 30", max_length=64)
    discount_amount: Decimal = Field(
        default=Decimal("0.00"), ge=Decimal("0.00"), max_digits=14, decimal_places=2
    )
    notes: str = Field(default="", max_length=2000)
    items: list[FinanceInvoiceItemCreate] = Field(min_length=1)


class FinanceInvoiceUpdate(BaseModel):
    customer_id: uuid.UUID | None = None
    issue_date: date | None = None
    due_date: date | None = None
    currency: str | None = Field(default=None, pattern=r"^[A-Z]{3}$")
    payment_terms: str | None = Field(default=None, max_length=64)
    discount_amount: Decimal | None = Field(
        default=None, ge=Decimal("0.00"), max_digits=14, decimal_places=2
    )
    notes: str | None = Field(default=None, max_length=2000)
    items: list[FinanceInvoiceItemCreate] | None = Field(default=None, min_length=1)


class FinanceInvoiceVoidRequest(BaseModel):
    reason: str = Field(default="", max_length=255)


class FinancePaymentCreate(BaseModel):
    amount: Decimal = Field(gt=Decimal("0.00"), max_digits=14, decimal_places=2)
    payment_date: date
    method: Literal["bank_transfer", "card", "cash", "upi", "other"] = "bank_transfer"
    reference: str = Field(default="", max_length=80)
    idempotency_key: str | None = Field(default=None, min_length=4, max_length=80)
    notes: str = Field(default="", max_length=255)


class FinancePaymentRead(BaseModel):
    id: uuid.UUID
    invoice_id: uuid.UUID
    amount: Decimal
    payment_date: date
    method: str
    reference: str
    notes: str
    created_at: datetime


class FinancePaymentHistoryRead(FinancePaymentRead):
    invoice_number: str
    customer_id: uuid.UUID
    customer_name: str
    currency: str


class FinanceInvoiceRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    invoice_number: str
    customer_id: uuid.UUID
    customer_name: str
    erp_sale_id: uuid.UUID | None
    issue_date: date
    due_date: date
    currency: str
    status: str
    payment_terms: str = "Net 30"
    is_overdue: bool
    subtotal_amount: Decimal
    discount_amount: Decimal
    tax_amount: Decimal
    total_amount: Decimal
    amount_paid: Decimal
    balance_due: Decimal
    notes: str
    sent_at: datetime | None = None
    void_reason: str = ""
    voided_at: datetime | None = None
    created_at: datetime


class FinanceInvoiceDetailRead(FinanceInvoiceRead):
    items: list[FinanceInvoiceItemRead]
    payments: list[FinancePaymentRead]


class FinanceMonthlyTrend(BaseModel):
    month: str
    income: Decimal
    expense: Decimal


class FinanceSummaryRead(BaseModel):
    total_income: Decimal
    total_expenses: Decimal
    net_operating_difference: Decimal
    total_invoiced: Decimal
    cash_received: Decimal
    outstanding_balance: Decimal
    paid_invoices_count: int
    overdue_invoices_count: int
    draft_invoices_count: int = 0
    issued_invoices_count: int = 0
    partially_paid_invoices_count: int = 0
    void_invoices_count: int = 0
    monthly_trends: list[FinanceMonthlyTrend]


class FinanceAgingBucketRead(BaseModel):
    bucket: str
    invoices_count: int
    total_balance: Decimal


class FinanceReceivablesCustomerSummary(BaseModel):
    customer_id: uuid.UUID
    customer_name: str
    customer_code: str
    open_invoices_count: int
    overdue_invoices_count: int
    total_invoiced: Decimal
    amount_paid: Decimal
    outstanding_balance: Decimal


class FinanceReceivablesReportRead(BaseModel):
    as_of_date: date
    total_invoiced: Decimal
    cash_received: Decimal
    outstanding_receivables: Decimal
    overdue_receivables: Decimal
    overdue_invoices_count: int
    status_counts: dict[str, int]
    aging_buckets: list[FinanceAgingBucketRead]
    overdue_invoices: list[FinanceInvoiceRead]
    customer_balances: list[FinanceReceivablesCustomerSummary]
