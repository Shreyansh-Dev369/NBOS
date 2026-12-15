"""Canonical NBOS module registry and inter-module dependency graph."""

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
    status_label: str  # Honest maturity marker: "foundation" | "planned_phase_2"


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
        status_label="foundation",
    ),
    ModuleSpec(
        code="crm",
        name="CRM",
        summary="Leads, contacts, companies, deals, pipelines, and follow-ups.",
        depends_on=("tasks", "erp_core"),
        default_enabled=True,
        sort_order=3,
        status_label="foundation",
    ),
    ModuleSpec(
        code="finance",
        name="Finance",
        summary="Income, expenses, invoices, billing records, and operational summaries.",
        depends_on=("erp_core",),
        default_enabled=False,
        sort_order=4,
        status_label="foundation",
    ),
    ModuleSpec(
        code="projects",
        name="Project Management",
        summary="Projects, milestones, members, and shared task execution.",
        depends_on=("tasks",),
        default_enabled=True,
        sort_order=5,
        status_label="foundation",
    ),
    ModuleSpec(
        code="ai_assistant",
        name="AI Business Intelligence",
        summary="Permission-aware business assistant, RAG knowledge, and governed AI workflows.",
        depends_on=(),
        default_enabled=True,
        sort_order=6,
        status_label="foundation",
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
