"""Pydantic schemas for NBOS V2 Payroll module."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field

ComponentKind = Literal["earning", "deduction", "employer_contribution"]
CalcMethod = Literal["fixed", "percent_of_base"]
AdjustmentKind = Literal["bonus", "reimbursement", "deduction", "correction"]


class PayrollRuleSetCreate(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    jurisdiction_code: str = Field(default="GENERIC", min_length=2, max_length=32)
    version: str = Field(default="1.0.0", min_length=1, max_length=32)
    effective_from: date
    effective_to: date | None = None
    source_reference: str = Field(default="", max_length=255)
    # Explicit non-statutory deductions list: [{"label": "...", "percent_of_gross": "5.00"}]
    rules_json: dict[str, Any] = Field(default_factory=dict)


class PayrollRuleSetRead(BaseModel):
    id: uuid.UUID
    name: str
    jurisdiction_code: str
    version: str
    effective_from: date
    effective_to: date | None
    statutory_compliance_claimed: bool
    source_reference: str
    rules_json: dict[str, Any]
    is_active: bool


class PayrollComponentCreate(BaseModel):
    code: str = Field(min_length=2, max_length=32)
    name: str = Field(min_length=2, max_length=120)
    kind: ComponentKind
    calc_method: CalcMethod = "fixed"
    default_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    default_percent: Decimal = Field(default=Decimal("0.00"), ge=0, le=100)


class PayrollComponentUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    kind: ComponentKind | None = None
    calc_method: CalcMethod | None = None
    default_amount: Decimal | None = Field(default=None, ge=0)
    default_percent: Decimal | None = Field(default=None, ge=0, le=100)
    is_active: bool | None = None


class PayrollComponentRead(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    kind: str
    calc_method: str
    default_amount: Decimal
    default_percent: Decimal
    is_active: bool


class PayrollStructureItemInput(BaseModel):
    component_id: uuid.UUID
    amount_override: Decimal | None = Field(default=None, ge=0)
    percent_override: Decimal | None = Field(default=None, ge=0, le=100)


class PayrollStructureCreate(BaseModel):
    code: str = Field(min_length=2, max_length=32)
    name: str = Field(min_length=2, max_length=120)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    pay_frequency: Literal["monthly", "biweekly", "weekly"] = "monthly"
    description: str = Field(default="", max_length=255)
    items: list[PayrollStructureItemInput] = Field(default_factory=list)


class PayrollStructureItemRead(BaseModel):
    id: uuid.UUID
    component_id: uuid.UUID
    component_code: str
    component_name: str
    kind: str
    calc_method: str
    amount_override: Decimal | None
    percent_override: Decimal | None


class PayrollStructureRead(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    currency: str
    pay_frequency: str
    description: str
    is_active: bool
    items: list[PayrollStructureItemRead]


class PayrollCompensationCreate(BaseModel):
    employee_id: uuid.UUID
    salary_structure_id: uuid.UUID | None = None
    base_salary: Decimal = Field(ge=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    pay_frequency: Literal["monthly", "biweekly", "weekly"] = "monthly"
    payment_method: str = Field(default="bank_transfer", max_length=32)
    bank_account_last4: str = Field(default="", max_length=8)
    effective_from: date


class PayrollCompensationRead(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    salary_structure_id: uuid.UUID | None
    salary_structure_name: str | None
    base_salary: Decimal
    currency: str
    pay_frequency: str
    payment_method: str
    bank_account_last4: str
    effective_from: date
    is_active: bool


class PayrollPeriodCreate(BaseModel):
    code: str = Field(min_length=2, max_length=32)
    name: str = Field(min_length=2, max_length=100)
    start_date: date
    end_date: date
    pay_date: date


class PayrollPeriodRead(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    start_date: date
    end_date: date
    pay_date: date
    status: str


class PayrollAdjustmentCreate(BaseModel):
    period_id: uuid.UUID
    employee_id: uuid.UUID
    kind: AdjustmentKind
    amount: Decimal = Field(gt=0)
    reason: str = Field(min_length=2, max_length=255)


class PayrollAdjustmentRead(BaseModel):
    id: uuid.UUID
    period_id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    kind: str
    amount: Decimal
    reason: str
    created_at: datetime


class PayrollRunCreate(BaseModel):
    period_id: uuid.UUID
    rule_set_id: uuid.UUID | None = None
    idempotency_key: str | None = Field(default=None, max_length=80)
    notes: str = Field(default="", max_length=2000)


class PayrollRunDecisionRequest(BaseModel):
    decision: Literal["approve", "reject"]
    rejection_reason: str = Field(default="", max_length=255)


class PayrollRunItemRead(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    base_salary: Decimal
    total_earnings: Decimal
    total_adjustments: Decimal
    gross_pay: Decimal
    total_deductions: Decimal
    employer_contributions: Decimal
    net_pay: Decimal
    breakdown_json: dict[str, Any]


class PayrollRunRead(BaseModel):
    id: uuid.UUID
    run_number: str
    period_id: uuid.UUID
    period_name: str
    rule_set_id: uuid.UUID | None
    rule_set_name: str | None
    currency: str
    status: str
    employee_count: int
    total_gross: Decimal
    total_deductions: Decimal
    total_net: Decimal
    total_employer_contributions: Decimal
    statutory_compliance_claimed: bool
    reconciled_transaction_id: uuid.UUID | None
    rejection_reason: str
    notes: str
    submitted_at: datetime | None
    approved_at: datetime | None
    finalized_at: datetime | None
    created_at: datetime
    items: list[PayrollRunItemRead] = Field(default_factory=list)


class PayrollPayslipRead(BaseModel):
    id: uuid.UUID
    payslip_number: str
    payroll_run_id: uuid.UUID
    period_id: uuid.UUID
    period_name: str
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    currency: str
    gross_pay: Decimal
    total_deductions: Decimal
    net_pay: Decimal
    statutory_compliance_claimed: bool
    snapshot_json: dict[str, Any]
    issued_at: datetime


class PayrollSummaryRead(BaseModel):
    active_compensations: int
    open_periods: int
    pending_approval_runs: int
    finalized_runs: int
    total_finalized_gross: Decimal
    total_finalized_net: Decimal
    total_finalized_deductions: Decimal
    currency: str
    jurisdiction_disclaimer: str
