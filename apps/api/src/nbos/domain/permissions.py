"""Canonical NBOS permission catalog, system roles, and configurable V2 role templates."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class PermissionSpec:
    code: str
    module_code: str
    description: str


@dataclass(frozen=True)
class RoleTemplateSpec:
    slug: str
    name: str
    description: str
    permissions: tuple[str, ...]


PERMISSION_CATALOG: tuple[PermissionSpec, ...] = (
    # Platform & Organization Administration
    PermissionSpec("org.read", "platform", "View organization profile and workspace overview."),
    PermissionSpec("org.update", "platform", "Edit organization profile and workspace settings."),
    PermissionSpec(
        "members.read",
        "platform",
        "View organization members and pending invitations.",
    ),
    PermissionSpec("members.invite", "platform", "Invite new members to the organization."),
    PermissionSpec("members.manage", "platform", "Change member roles or suspend memberships."),
    PermissionSpec("roles.read", "platform", "View organization roles and permission matrix."),
    PermissionSpec("roles.manage", "platform", "Create and manage custom organization roles."),
    PermissionSpec("modules.read", "platform", "View organization module configuration."),
    PermissionSpec("modules.configure", "platform", "Enable or disable organization modules."),
    PermissionSpec("audit.read", "platform", "Read immutable organization audit event history."),
    PermissionSpec("notifications.read", "platform", "Read personal workspace notifications."),
    PermissionSpec("integrations.read", "platform", "Inspect integration configuration status."),
    PermissionSpec("integrations.manage", "platform", "Configure external and MCP integrations."),
    # Core Business Modules (V1)
    PermissionSpec("crm.read", "crm", "View CRM records and pipeline entities."),
    PermissionSpec("crm.write", "crm", "Create and update CRM records."),
    PermissionSpec("crm.delete", "crm", "Archive or delete CRM records."),
    PermissionSpec("erp_core.read", "erp_core", "View ERP core operational entities."),
    PermissionSpec("erp_core.write", "erp_core", "Create and update ERP core entities."),
    PermissionSpec("erp_core.delete", "erp_core", "Archive or delete ERP core entities."),
    PermissionSpec("finance.read", "finance", "View financial records and summaries."),
    PermissionSpec("finance.write", "finance", "Create and update financial records."),
    PermissionSpec("finance.approve", "finance", "Approve financial transactions and invoices."),
    PermissionSpec("finance.delete", "finance", "Void or delete draft financial records."),
    PermissionSpec("projects.read", "projects", "View projects and milestones."),
    PermissionSpec("projects.write", "projects", "Create and update projects and milestones."),
    PermissionSpec("projects.manage", "projects", "Manage project members and ownership."),
    PermissionSpec("projects.delete", "projects", "Archive or delete projects."),
    PermissionSpec("tasks.read", "tasks", "View workspace and assigned tasks."),
    PermissionSpec("tasks.write", "tasks", "Create and update tasks."),
    PermissionSpec("tasks.delete", "tasks", "Delete workspace tasks."),
    # AI Layer (V1)
    PermissionSpec("ai.use", "ai_assistant", "Access AI Business Assistant capabilities."),
    PermissionSpec(
        "ai.knowledge.write",
        "ai_assistant",
        "Register and ingest AI knowledge sources.",
    ),
    PermissionSpec("ai.approve", "ai_assistant", "Approve sensitive AI-proposed actions."),
    PermissionSpec(
        "ai.usage.read",
        "ai_assistant",
        "Inspect tenant AI usage, cost telemetry, and quota policies.",
    ),
    PermissionSpec(
        "ai.manage",
        "ai_assistant",
        "Configure AI models, specialist agents, and tenant quota policies.",
    ),
    PermissionSpec(
        "ai.workflows.read",
        "ai_assistant",
        "View automated business workflows and execution runs.",
    ),
    PermissionSpec(
        "ai.workflows.manage",
        "ai_assistant",
        "Create, toggle, and run automated business workflows.",
    ),
    # HRMS (V2)
    PermissionSpec(
        "hr.employees.read",
        "hrms",
        "View employee directory and non-sensitive employment profiles.",
    ),
    PermissionSpec(
        "hr.employees.write",
        "hrms",
        "Create, update, and manage employee lifecycle records.",
    ),
    PermissionSpec(
        "hr.employees.sensitive.read",
        "hrms",
        "View restricted personal PII and employment contact fields on employee records.",
    ),
    PermissionSpec(
        "hr.org.manage",
        "hrms",
        "Manage organizational hierarchy, teams, and designations.",
    ),
    PermissionSpec(
        "hr.documents.read",
        "hrms",
        "List and download employee document metadata and files.",
    ),
    PermissionSpec(
        "hr.documents.write",
        "hrms",
        "Upload and manage employee documents.",
    ),
    PermissionSpec(
        "hr.attendance.read",
        "hrms",
        "View team and organization attendance logs and reports.",
    ),
    PermissionSpec(
        "hr.attendance.write",
        "hrms",
        "Check in/out and submit personal attendance correction requests.",
    ),
    PermissionSpec(
        "hr.attendance.approve",
        "hrms",
        "Approve or reject attendance correction requests.",
    ),
    PermissionSpec(
        "hr.leave.read",
        "hrms",
        "View leave types, policies, balances, and calendars.",
    ),
    PermissionSpec(
        "hr.leave.write",
        "hrms",
        "Submit and cancel leave requests.",
    ),
    PermissionSpec(
        "hr.leave.approve",
        "hrms",
        "Approve or reject leave requests and manage leave policies/balances.",
    ),
    PermissionSpec(
        "hr.recruitment.read",
        "hrms",
        "View job openings, candidates, applications, and interviews.",
    ),
    PermissionSpec(
        "hr.recruitment.write",
        "hrms",
        "Manage job openings, candidates, applications, and interview schedules.",
    ),
    PermissionSpec(
        "hr.recruitment.decide",
        "hrms",
        "Record hiring decisions, issue offers, and convert hired candidates to employees.",
    ),
    # Payroll (V2)
    PermissionSpec(
        "payroll.read",
        "payroll",
        "View salary structures, compensation records, payroll runs, and payroll reports.",
    ),
    PermissionSpec(
        "payroll.write",
        "payroll",
        "Configure salary structures, rule sets, compensations, periods, and draft runs.",
    ),
    PermissionSpec(
        "payroll.approve",
        "payroll",
        "Approve, finalize, generate payslips, and reconcile payroll runs to Finance.",
    ),
    PermissionSpec(
        "payroll.payslips.self_read",
        "payroll",
        "View and download only the authenticated employee's own finalized payslips.",
    ),
    # Inventory (V2)
    PermissionSpec(
        "inventory.read",
        "inventory",
        "View stock levels, movements, reservations, and inventory reports.",
    ),
    PermissionSpec(
        "inventory.write",
        "inventory",
        "Record stock movements, adjustments, reservations, and reconciliations.",
    ),
    PermissionSpec(
        "inventory.override_negative",
        "inventory",
        "Authorize negative stock deductions when product policy explicitly permits.",
    ),
    # Warehouse (V2)
    PermissionSpec(
        "warehouse.read",
        "warehouse",
        "View warehouses, zones, bins, site stock levels, and transfers.",
    ),
    PermissionSpec(
        "warehouse.write",
        "warehouse",
        "Manage warehouses, locations, transfer requests, dispatches, and receipts.",
    ),
    PermissionSpec(
        "warehouse.approve",
        "warehouse",
        "Approve warehouse stock transfers and resolve discrepancies.",
    ),
    # Procurement & Suppliers (V2)
    PermissionSpec(
        "procurement.read",
        "procurement",
        "View suppliers, purchase requests, RFQs, quotations, POs, GRNs, and returns.",
    ),
    PermissionSpec(
        "procurement.write",
        "procurement",
        "Create and update suppliers, PRs, RFQs, POs, goods receipts, and returns.",
    ),
    PermissionSpec(
        "procurement.approve",
        "procurement",
        "Approve purchase requests and purchase orders and reconcile supplier invoices.",
    ),
    # Supply Chain (V2)
    PermissionSpec(
        "supply_chain.read",
        "supply_chain",
        "View supply chain overview, incoming POs, shipments, and exceptions.",
    ),
    PermissionSpec(
        "supply_chain.write",
        "supply_chain",
        "Record internal shipment updates and manage operational exceptions.",
    ),
    # Marketing (V2)
    PermissionSpec(
        "marketing.read",
        "marketing",
        "View marketing campaigns, segments, activities, expenses, and attribution.",
    ),
    PermissionSpec(
        "marketing.write",
        "marketing",
        "Create and manage marketing campaigns, segments, expenses, and lead attribution.",
    ),
    # Helpdesk & Support (V2)
    PermissionSpec(
        "helpdesk.read",
        "helpdesk",
        "View customer-visible support tickets and SLA status.",
    ),
    PermissionSpec(
        "helpdesk.write",
        "helpdesk",
        "Create tickets, post customer replies, upload attachments, and update status.",
    ),
    PermissionSpec(
        "helpdesk.internal_notes",
        "helpdesk",
        "Read and write internal-only agent notes hidden from customers.",
    ),
    PermissionSpec(
        "helpdesk.manage",
        "helpdesk",
        "Configure SLA policies, escalation rules, and assign/escalate support tickets.",
    ),
    # Advanced Business Intelligence (V2)
    PermissionSpec(
        "bi.read",
        "bi",
        "Access Advanced Business Intelligence dashboards across permitted modules.",
    ),
    PermissionSpec(
        "bi.export",
        "bi",
        "Export authorized Business Intelligence reports as CSV.",
    ),
)

VALID_PERMISSION_CODES: frozenset[str] = frozenset(p.code for p in PERMISSION_CATALOG)

SYSTEM_ROLE_DEFINITIONS: dict[str, dict[str, object]] = {
    "owner": {
        "name": "Organization Owner",
        "description": "Full administrative, billing, module, security, and operational control.",
        "permissions": tuple(p.code for p in PERMISSION_CATALOG),
    },
    "admin": {
        "name": "Administrator",
        "description": (
            "Manages team members, roles, modules, integrations, and business operations."
        ),
        "permissions": tuple(p.code for p in PERMISSION_CATALOG if p.code != "org.update"),
    },
    "manager": {
        "name": "Manager",
        "description": (
            "Operates core business modules and approves finance, leave, attendance, "
            "and procurement items without restricted payroll or HR PII access."
        ),
        "permissions": (
            "org.read",
            "members.read",
            "members.invite",
            "roles.read",
            "modules.read",
            "notifications.read",
            "integrations.read",
            "crm.read",
            "crm.write",
            "erp_core.read",
            "erp_core.write",
            "finance.read",
            "finance.write",
            "finance.approve",
            "projects.read",
            "projects.write",
            "projects.manage",
            "tasks.read",
            "tasks.write",
            "tasks.delete",
            "ai.use",
            "ai.knowledge.write",
            "ai.usage.read",
            "ai.workflows.read",
            "ai.workflows.manage",
            "hr.employees.read",
            "hr.attendance.read",
            "hr.attendance.write",
            "hr.attendance.approve",
            "hr.leave.read",
            "hr.leave.write",
            "hr.leave.approve",
            "hr.recruitment.read",
            "inventory.read",
            "inventory.write",
            "warehouse.read",
            "procurement.read",
            "procurement.write",
            "procurement.approve",
            "supply_chain.read",
            "marketing.read",
            "marketing.write",
            "helpdesk.read",
            "helpdesk.write",
            "helpdesk.internal_notes",
            "helpdesk.manage",
            "bi.read",
        ),
    },
    "employee": {
        "name": "Employee",
        "description": (
            "Standard workspace contributor with self-service HR attendance, leave, "
            "and personal payslip access."
        ),
        "permissions": (
            "org.read",
            "modules.read",
            "notifications.read",
            "crm.read",
            "crm.write",
            "erp_core.read",
            "projects.read",
            "tasks.read",
            "tasks.write",
            "ai.use",
            "hr.employees.read",
            "hr.attendance.write",
            "hr.leave.write",
            "payroll.payslips.self_read",
            "inventory.read",
            "helpdesk.read",
        ),
    },
}

ROLE_TEMPLATES: tuple[RoleTemplateSpec, ...] = (
    RoleTemplateSpec(
        slug="hr-administrator",
        name="HR Administrator",
        description=(
            "Full HRMS administration including sensitive employee profiles and org structure."
        ),
        permissions=(
            "org.read",
            "modules.read",
            "notifications.read",
            "members.read",
            "erp_core.read",
            "hr.employees.read",
            "hr.employees.write",
            "hr.employees.sensitive.read",
            "hr.org.manage",
            "hr.documents.read",
            "hr.documents.write",
            "hr.attendance.read",
            "hr.attendance.write",
            "hr.attendance.approve",
            "hr.leave.read",
            "hr.leave.write",
            "hr.leave.approve",
            "hr.recruitment.read",
            "hr.recruitment.write",
            "hr.recruitment.decide",
            "bi.read",
            "ai.use",
        ),
    ),
    RoleTemplateSpec(
        slug="hr-manager",
        name="HR Manager",
        description="Manages employee profiles, attendance, leave approvals, and recruitment.",
        permissions=(
            "org.read",
            "modules.read",
            "notifications.read",
            "members.read",
            "erp_core.read",
            "hr.employees.read",
            "hr.employees.write",
            "hr.documents.read",
            "hr.attendance.read",
            "hr.attendance.write",
            "hr.attendance.approve",
            "hr.leave.read",
            "hr.leave.write",
            "hr.leave.approve",
            "hr.recruitment.read",
            "hr.recruitment.write",
            "hr.recruitment.decide",
            "bi.read",
            "ai.use",
        ),
    ),
    RoleTemplateSpec(
        slug="recruiter",
        name="Recruiter",
        description="Manages job openings, candidate pipeline, applications, and interviews.",
        permissions=(
            "org.read",
            "modules.read",
            "notifications.read",
            "hr.employees.read",
            "hr.recruitment.read",
            "hr.recruitment.write",
            "ai.use",
        ),
    ),
    RoleTemplateSpec(
        slug="employee-self-service",
        name="Employee (Self-Service)",
        description=(
            "Self-service attendance, leave applications, directory view, and own payslips."
        ),
        permissions=(
            "org.read",
            "modules.read",
            "notifications.read",
            "tasks.read",
            "tasks.write",
            "hr.employees.read",
            "hr.attendance.write",
            "hr.leave.write",
            "payroll.payslips.self_read",
            "ai.use",
        ),
    ),
    RoleTemplateSpec(
        slug="payroll-administrator",
        name="Payroll Administrator",
        description=(
            "Manages compensation, payroll runs, approvals, payslips, and ledger reconciliation."
        ),
        permissions=(
            "org.read",
            "modules.read",
            "notifications.read",
            "hr.employees.read",
            "hr.employees.sensitive.read",
            "hr.attendance.read",
            "hr.leave.read",
            "finance.read",
            "payroll.read",
            "payroll.write",
            "payroll.approve",
            "payroll.payslips.self_read",
            "bi.read",
        ),
    ),
    RoleTemplateSpec(
        slug="finance-manager",
        name="Finance Manager",
        description=(
            "Full Finance control with read-only payroll summary and procurement reconciliation."
        ),
        permissions=(
            "org.read",
            "modules.read",
            "notifications.read",
            "erp_core.read",
            "finance.read",
            "finance.write",
            "finance.approve",
            "finance.delete",
            "payroll.read",
            "procurement.read",
            "procurement.approve",
            "bi.read",
            "bi.export",
            "ai.use",
        ),
    ),
    RoleTemplateSpec(
        slug="inventory-manager",
        name="Inventory Manager",
        description=(
            "Manages SKUs, stock movements, adjustments, reservations, and reconciliations."
        ),
        permissions=(
            "org.read",
            "modules.read",
            "notifications.read",
            "erp_core.read",
            "erp_core.write",
            "inventory.read",
            "inventory.write",
            "inventory.override_negative",
            "warehouse.read",
            "warehouse.approve",
            "procurement.read",
            "supply_chain.read",
            "bi.read",
            "ai.use",
        ),
    ),
    RoleTemplateSpec(
        slug="warehouse-operator",
        name="Warehouse Operator",
        description="Executes warehouse dispatches, receipts, stock checks, and bin operations.",
        permissions=(
            "org.read",
            "modules.read",
            "notifications.read",
            "erp_core.read",
            "inventory.read",
            "inventory.write",
            "warehouse.read",
            "warehouse.write",
            "supply_chain.read",
        ),
    ),
    RoleTemplateSpec(
        slug="procurement-manager",
        name="Procurement Manager",
        description=(
            "Manages suppliers, purchase requisitions, RFQs, quotations, POs, and goods receipts."
        ),
        permissions=(
            "org.read",
            "modules.read",
            "notifications.read",
            "erp_core.read",
            "erp_core.write",
            "inventory.read",
            "warehouse.read",
            "procurement.read",
            "procurement.write",
            "supply_chain.read",
            "supply_chain.write",
            "bi.read",
            "ai.use",
        ),
    ),
    RoleTemplateSpec(
        slug="procurement-approver",
        name="Procurement Approver",
        description=(
            "Approves purchase requests, purchase orders, and supplier invoice reconciliations."
        ),
        permissions=(
            "org.read",
            "modules.read",
            "notifications.read",
            "erp_core.read",
            "finance.read",
            "inventory.read",
            "procurement.read",
            "procurement.approve",
            "supply_chain.read",
            "bi.read",
        ),
    ),
    RoleTemplateSpec(
        slug="marketing-manager",
        name="Marketing Manager",
        description="Manages campaigns, segments, budgets, expenses, and CRM lead attribution.",
        permissions=(
            "org.read",
            "modules.read",
            "notifications.read",
            "crm.read",
            "crm.write",
            "marketing.read",
            "marketing.write",
            "bi.read",
            "ai.use",
        ),
    ),
    RoleTemplateSpec(
        slug="support-agent",
        name="Support Agent",
        description=(
            "Handles customer support tickets, customer replies, and internal investigation notes."
        ),
        permissions=(
            "org.read",
            "modules.read",
            "notifications.read",
            "crm.read",
            "erp_core.read",
            "helpdesk.read",
            "helpdesk.write",
            "helpdesk.internal_notes",
            "ai.use",
        ),
    ),
    RoleTemplateSpec(
        slug="support-manager",
        name="Support Manager",
        description="Manages support teams, SLA policies, escalation rules, and support analytics.",
        permissions=(
            "org.read",
            "modules.read",
            "notifications.read",
            "crm.read",
            "erp_core.read",
            "helpdesk.read",
            "helpdesk.write",
            "helpdesk.internal_notes",
            "helpdesk.manage",
            "bi.read",
            "ai.use",
        ),
    ),
    RoleTemplateSpec(
        slug="business-analyst",
        name="Business Analyst",
        description=(
            "Read-only cross-module analytics and CSV export without restricted payroll or HR PII."
        ),
        permissions=(
            "org.read",
            "modules.read",
            "notifications.read",
            "crm.read",
            "erp_core.read",
            "finance.read",
            "projects.read",
            "tasks.read",
            "inventory.read",
            "warehouse.read",
            "procurement.read",
            "supply_chain.read",
            "marketing.read",
            "helpdesk.read",
            "hr.employees.read",
            "hr.attendance.read",
            "hr.leave.read",
            "bi.read",
            "bi.export",
            "ai.use",
        ),
    ),
)

ROLE_TEMPLATES_BY_SLUG: dict[str, RoleTemplateSpec] = {t.slug: t for t in ROLE_TEMPLATES}
