"""Payroll ORM models: rule sets, salary structures, compensation, periods, runs, payslips."""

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
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from nbos.db.base import Base, JSONBCompat, TimestampMixin, UUIDPrimaryKeyMixin, utc_now


class PayrollRuleSet(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Versioned jurisdiction rule definitions separated from core Decimal engine."""

    __tablename__ = "payroll_rule_sets"
    __table_args__ = (
        UniqueConstraint(
            "organization_id",
            "jurisdiction_code",
            "version",
            name="uq_payroll_rule_org_jur_ver",
        ),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(140), nullable=False)
    jurisdiction_code: Mapped[str] = mapped_column(
        String(32), default="GENERIC", nullable=False
    )
    version: Mapped[str] = mapped_column(String(32), default="1.0.0", nullable=False)
    effective_from: Mapped[date] = mapped_column(Date, nullable=False)
    effective_to: Mapped[date | None] = mapped_column(Date, nullable=True)
    # Honest statutory flag: False unless externally verified and documented.
    statutory_compliance_claimed: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )
    source_reference: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    rules_json: Mapped[dict[str, Any]] = mapped_column(
        JSONBCompat, default=dict, nullable=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class PayrollSalaryComponent(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "payroll_salary_components"
    __table_args__ = (
        UniqueConstraint("organization_id", "code", name="uq_payroll_comp_org_code"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    kind: Mapped[str] = mapped_column(
        String(28), nullable=False
    )  # earning | deduction | employer_contribution
    calc_method: Mapped[str] = mapped_column(
        String(24), default="fixed", nullable=False
    )  # fixed | percent_of_base
    default_amount: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    default_percent: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("0.00"), nullable=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class PayrollSalaryStructure(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "payroll_salary_structures"
    __table_args__ = (
        UniqueConstraint("organization_id", "code", name="uq_payroll_struct_org_code"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    pay_frequency: Mapped[str] = mapped_column(
        String(24), default="monthly", nullable=False
    )  # monthly | biweekly | weekly
    description: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    items: Mapped[list[PayrollSalaryStructureItem]] = relationship(
        back_populates="structure", cascade="all, delete-orphan"
    )


class PayrollSalaryStructureItem(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "payroll_salary_structure_items"
    __table_args__ = (
        UniqueConstraint(
            "structure_id", "component_id", name="uq_payroll_struct_item_comp"
        ),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    structure_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("payroll_salary_structures.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    component_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("payroll_salary_components.id", ondelete="RESTRICT"),
        nullable=False,
    )
    amount_override: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True)
    percent_override: Mapped[Decimal | None] = mapped_column(Numeric(6, 2), nullable=True)

    structure: Mapped[PayrollSalaryStructure] = relationship(back_populates="items")
    component: Mapped[PayrollSalaryComponent] = relationship()


class PayrollEmployeeCompensation(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "payroll_employee_compensations"
    __table_args__ = (
        CheckConstraint("base_salary >= 0", name="ck_payroll_comp_base_nonneg"),
        Index("ix_payroll_emp_comp_org_emp", "organization_id", "employee_id"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_employees.id", ondelete="CASCADE"),
        nullable=False,
    )
    salary_structure_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("payroll_salary_structures.id", ondelete="SET NULL"),
        nullable=True,
    )
    base_salary: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    pay_frequency: Mapped[str] = mapped_column(String(24), default="monthly", nullable=False)
    payment_method: Mapped[str] = mapped_column(
        String(32), default="bank_transfer", nullable=False
    )
    bank_account_last4: Mapped[str] = mapped_column(String(8), default="", nullable=False)
    effective_from: Mapped[date] = mapped_column(Date, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    employee: Mapped[Any] = relationship("HREmployee")
    salary_structure: Mapped[PayrollSalaryStructure | None] = relationship()


class PayrollPeriod(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "payroll_periods"
    __table_args__ = (
        UniqueConstraint("organization_id", "code", name="uq_payroll_period_org_code"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    pay_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(
        String(24), default="open", nullable=False
    )  # open | locked | closed


class PayrollRun(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "payroll_runs"
    __table_args__ = (
        UniqueConstraint("organization_id", "run_number", name="uq_payroll_run_org_num"),
        Index(
            "uq_payroll_run_org_idem",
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
    run_number: Mapped[str] = mapped_column(String(48), nullable=False)
    period_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("payroll_periods.id", ondelete="RESTRICT"),
        nullable=False,
    )
    rule_set_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("payroll_rule_sets.id", ondelete="SET NULL"),
        nullable=True,
    )
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    status: Mapped[str] = mapped_column(
        String(28), default="draft", nullable=False
    )  # draft | pending_approval | approved | finalized | rejected
    employee_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_gross: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    total_deductions: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    total_net: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    total_employer_contributions: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    statutory_compliance_claimed: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )
    idempotency_key: Mapped[str | None] = mapped_column(String(80), nullable=True)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    approved_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finalized_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reconciled_transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("finance_transactions.id", ondelete="SET NULL"),
        nullable=True,
    )
    rejection_reason: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)

    period: Mapped[PayrollPeriod] = relationship()
    rule_set: Mapped[PayrollRuleSet | None] = relationship()
    items: Mapped[list[PayrollRunItem]] = relationship(
        back_populates="payroll_run", cascade="all, delete-orphan"
    )


class PayrollRunItem(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "payroll_run_items"
    __table_args__ = (
        UniqueConstraint("payroll_run_id", "employee_id", name="uq_payroll_item_run_emp"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    payroll_run_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("payroll_runs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_employees.id", ondelete="RESTRICT"),
        nullable=False,
    )
    base_salary: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    total_earnings: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    total_adjustments: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    gross_pay: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    total_deductions: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    employer_contributions: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    net_pay: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    breakdown_json: Mapped[dict[str, Any]] = mapped_column(
        JSONBCompat, default=dict, nullable=False
    )

    payroll_run: Mapped[PayrollRun] = relationship(back_populates="items")
    employee: Mapped[Any] = relationship("HREmployee")


class PayrollAdjustment(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "payroll_adjustments"
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_payroll_adj_positive"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    period_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("payroll_periods.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_employees.id", ondelete="CASCADE"),
        nullable=False,
    )
    kind: Mapped[str] = mapped_column(
        String(28), nullable=False
    )  # bonus | reimbursement | deduction | correction
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    reason: Mapped[str] = mapped_column(String(255), nullable=False)
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )

    employee: Mapped[Any] = relationship("HREmployee")


class PayrollPayslip(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "payroll_payslips"
    __table_args__ = (
        UniqueConstraint("payroll_run_id", "employee_id", name="uq_payroll_slip_run_emp"),
        UniqueConstraint("organization_id", "payslip_number", name="uq_payroll_slip_org_num"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    payslip_number: Mapped[str] = mapped_column(String(48), nullable=False)
    payroll_run_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("payroll_runs.id", ondelete="RESTRICT"),
        nullable=False,
    )
    period_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("payroll_periods.id", ondelete="RESTRICT"),
        nullable=False,
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_employees.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    gross_pay: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    total_deductions: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    net_pay: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    statutory_compliance_claimed: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )
    snapshot_json: Mapped[dict[str, Any]] = mapped_column(
        JSONBCompat, default=dict, nullable=False
    )
    issued_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )

    employee: Mapped[Any] = relationship("HREmployee")
    period: Mapped[PayrollPeriod] = relationship()
