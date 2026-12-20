"""Deterministic Decimal-only core payroll calculation engine (zero float, zero fake tax rates).

Jurisdiction-specific rules are decoupled into versioned `PayrollRuleSet.rules_json` records.
Out of the box, NBOS provides only `GENERIC` (non-statutory) rule sets with zero invented
tax brackets or labour-law compliance claims.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Any

ZERO = Decimal("0.00")
HUNDRED = Decimal("100")


def d_money(val: Decimal | str | int) -> Decimal:
    return Decimal(str(val)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


@dataclass(frozen=True)
class ComponentLine:
    code: str
    name: str
    kind: str  # earning | deduction | employer_contribution
    calc_method: str  # fixed | percent_of_base
    amount: Decimal
    percent: Decimal


@dataclass(frozen=True)
class AdjustmentLine:
    kind: str  # bonus | reimbursement | deduction | correction
    amount: Decimal
    reason: str


@dataclass(frozen=True)
class PayrollCalculationResult:
    base_salary: Decimal
    total_earnings: Decimal
    total_adjustments: Decimal
    gross_pay: Decimal
    total_deductions: Decimal
    employer_contributions: Decimal
    net_pay: Decimal
    breakdown: dict[str, Any]


def _safe_decimal(raw: Any) -> Decimal:
    try:
        return Decimal(str(raw))
    except (InvalidOperation, ValueError, TypeError):
        return ZERO


def calculate_employee_payroll(
    *,
    base_salary: Decimal,
    components: list[ComponentLine],
    adjustments: list[AdjustmentLine],
    rules_json: dict[str, Any] | None,
    jurisdiction_code: str = "GENERIC",
    rule_version: str = "1.0.0",
) -> PayrollCalculationResult:
    """Compute a single employee's payroll deterministically using Decimal ROUND_HALF_UP."""
    base = d_money(max(ZERO, base_salary))
    earnings_lines: list[dict[str, str]] = [
        {"code": "BASE", "label": "Base Salary", "amount": str(base)}
    ]
    deduction_lines: list[dict[str, str]] = []
    employer_lines: list[dict[str, str]] = []

    extra_earnings = ZERO
    total_deductions = ZERO
    employer_total = ZERO

    for comp in components:
        if comp.calc_method == "percent_of_base":
            amt = d_money((base * comp.percent) / HUNDRED)
        else:
            amt = d_money(comp.amount)
        if amt <= ZERO:
            continue
        entry = {"code": comp.code, "label": comp.name, "amount": str(amt)}
        if comp.kind == "earning":
            extra_earnings = d_money(extra_earnings + amt)
            earnings_lines.append(entry)
        elif comp.kind == "deduction":
            total_deductions = d_money(total_deductions + amt)
            deduction_lines.append(entry)
        elif comp.kind == "employer_contribution":
            employer_total = d_money(employer_total + amt)
            employer_lines.append(entry)

    # Adjustments
    adj_earnings = ZERO
    adj_deductions = ZERO
    adjustment_lines: list[dict[str, str]] = []
    for adj in adjustments:
        amt = d_money(max(ZERO, adj.amount))
        if amt <= ZERO:
            continue
        adjustment_lines.append({"kind": adj.kind, "reason": adj.reason, "amount": str(amt)})
        if adj.kind in {"bonus", "reimbursement", "correction"}:
            adj_earnings = d_money(adj_earnings + amt)
        elif adj.kind == "deduction":
            adj_deductions = d_money(adj_deductions + amt)
            total_deductions = d_money(total_deductions + amt)

    gross_pay = d_money(base + extra_earnings + adj_earnings)
    net_adjustments = d_money(adj_earnings - adj_deductions)

    # Explicit configured rule-set formulas (never invented statutory taxes!)
    configured_rules = (rules_json or {}).get("configured_deductions")
    if isinstance(configured_rules, list):
        for rule in configured_rules:
            if not isinstance(rule, dict):
                continue
            label = str(rule.get("label", "Configured Rule")).strip()[:80]
            pct = _safe_decimal(rule.get("percent_of_gross", 0))
            fixed = _safe_decimal(rule.get("fixed_amount", 0))
            rule_amt = ZERO
            if pct > ZERO:
                rule_amt = d_money((gross_pay * pct) / HUNDRED)
            elif fixed > ZERO:
                rule_amt = d_money(fixed)
            if rule_amt > ZERO:
                total_deductions = d_money(total_deductions + rule_amt)
                deduction_lines.append(
                    {
                        "code": f"RULE-{jurisdiction_code}",
                        "label": label,
                        "amount": str(rule_amt),
                    }
                )

    net_pay = d_money(gross_pay - total_deductions)
    if net_pay < ZERO:
        net_pay = ZERO

    return PayrollCalculationResult(
        base_salary=base,
        total_earnings=d_money(base + extra_earnings),
        total_adjustments=net_adjustments,
        gross_pay=gross_pay,
        total_deductions=total_deductions,
        employer_contributions=employer_total,
        net_pay=net_pay,
        breakdown={
            "jurisdiction_code": jurisdiction_code,
            "rule_version": rule_version,
            "statutory_compliance_claimed": False,
            "earnings": earnings_lines,
            "adjustments": adjustment_lines,
            "deductions": deduction_lines,
            "employer_contributions": employer_lines,
        },
    )
