"""Canonical NBOS module registry and inter-module dependency graph (V1 + V2)."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class ModuleSpec:
    code: str
    name: str
    summary: str
    depends_on: tuple[str, ...]
    default_enabled: bool
    sort_order: int
    status_label: str  # "active"


MODULE_CATALOG: tuple[ModuleSpec, ...] = (
    ModuleSpec(
        code="tasks",
        name="Task Management",
        summary="Shared task backbone connecting CRM follow-ups, projects, and operations.",
        depends_on=(),
        default_enabled=True,
        sort_order=1,
        status_label="active",
    ),
    ModuleSpec(
        code="erp_core",
        name="ERP Core",
        summary="Shared organization units, products, customers, vendors, and operational records.",
        depends_on=(),
        default_enabled=True,
        sort_order=2,
        status_label="active",
    ),
    ModuleSpec(
        code="crm",
        name="CRM",
        summary="Leads, contacts, companies, deals, pipelines, and follow-ups.",
        depends_on=("tasks", "erp_core"),
        default_enabled=True,
        sort_order=3,
        status_label="active",
    ),
    ModuleSpec(
        code="finance",
        name="Finance",
        summary="Income, expenses, invoices, billing records, and operational summaries.",
        depends_on=("erp_core",),
        default_enabled=False,
        sort_order=4,
        status_label="active",
    ),
    ModuleSpec(
        code="projects",
        name="Project Management",
        summary="Projects, milestones, members, and shared task execution.",
        depends_on=("tasks",),
        default_enabled=True,
        sort_order=5,
        status_label="active",
    ),
    ModuleSpec(
        code="ai_assistant",
        name="AI Business Intelligence",
        summary="Permission-aware business assistant, RAG knowledge, and governed AI workflows.",
        depends_on=(),
        default_enabled=True,
        sort_order=6,
        status_label="active",
    ),
    # ---- V2 Enterprise Operations Modules ----
    ModuleSpec(
        code="hrms",
        name="HRMS",
        summary=(
            "Employees, org hierarchy, teams, designations, attendance, leave, and recruitment."
        ),
        depends_on=("erp_core",),
        default_enabled=False,
        sort_order=7,
        status_label="active",
    ),
    ModuleSpec(
        code="payroll",
        name="Payroll",
        summary=(
            "Salary structures, compensation records, periods, approval-gated payroll runs, "
            "and payslips (non-statutory generic rule engine)."
        ),
        depends_on=("hrms", "finance"),
        default_enabled=False,
        sort_order=8,
        status_label="active",
    ),
    ModuleSpec(
        code="inventory",
        name="Inventory Management",
        summary=(
            "SKU stock control, reservations, damaged stock, reorder thresholds, "
            "valuation, and reconciliations."
        ),
        depends_on=("erp_core",),
        default_enabled=False,
        sort_order=9,
        status_label="active",
    ),
    ModuleSpec(
        code="warehouse",
        name="Warehouse Management",
        summary=(
            "Multi-warehouse zones, bins, site stock balances, and traceable inter-warehouse "
            "transfers."
        ),
        depends_on=("inventory",),
        default_enabled=False,
        sort_order=10,
        status_label="active",
    ),
    ModuleSpec(
        code="procurement",
        name="Procurement & Suppliers",
        summary=(
            "Supplier profiles, purchase requests, RFQs, quotations, purchase orders, "
            "goods receipts, returns, and invoice reconciliation."
        ),
        depends_on=("erp_core", "inventory", "finance"),
        default_enabled=False,
        sort_order=11,
        status_label="active",
    ),
    ModuleSpec(
        code="supply_chain",
        name="Supply Chain",
        summary=(
            "Inbound PO tracking, stock availability, reorder alerts, internal shipment records, "
            "and operational exceptions."
        ),
        depends_on=("inventory", "procurement"),
        default_enabled=False,
        sort_order=12,
        status_label="active",
    ),
    ModuleSpec(
        code="marketing",
        name="Marketing",
        summary=(
            "Campaigns, audience segments, budgets, expenses, activities, and CRM lead "
            "attribution."
        ),
        depends_on=("crm",),
        default_enabled=False,
        sort_order=13,
        status_label="active",
    ),
    ModuleSpec(
        code="helpdesk",
        name="Helpdesk & Support",
        summary=(
            "Customer support tickets, internal notes, SLA policies, escalation rules, "
            "attachments, and resolution analytics."
        ),
        depends_on=("crm",),
        default_enabled=False,
        sort_order=14,
        status_label="active",
    ),
    ModuleSpec(
        code="bi",
        name="Advanced Business Intelligence",
        summary=(
            "Permission-aware executive reporting across finance, CRM, ERP, projects, "
            "HRMS, payroll, inventory, procurement, marketing, and helpdesk."
        ),
        depends_on=(),
        default_enabled=False,
        sort_order=15,
        status_label="active",
    ),
)

MODULES_BY_CODE: dict[str, ModuleSpec] = {m.code: m for m in MODULE_CATALOG}


def find_missing_prerequisites(
    *, module_code: str, currently_enabled: set[str]
) -> list[str]:
    """Return prerequisite module codes that must be enabled before `module_code`."""
    spec = MODULES_BY_CODE[module_code]
    return [dep for dep in spec.depends_on if dep not in currently_enabled]


def find_enabled_dependents(
    *, module_code: str, currently_enabled: set[str]
) -> list[str]:
    """Return active enabled modules that depend on `module_code`."""
    return [
        spec.code
        for spec in MODULE_CATALOG
        if spec.code in currently_enabled and module_code in spec.depends_on
    ]
