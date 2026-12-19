"""Canonical NBOS permission catalog and default system role definitions."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class PermissionSpec:
    code: str
    module_code: str
    description: str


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
    # Core Business Modules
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
    # AI Layer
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
        "permissions": tuple(
            p.code for p in PERMISSION_CATALOG if p.code != "org.update"
        )
        + ("org.update",),
    },
    "manager": {
        "name": "Manager",
        "description": (
            "Operates core business modules, approves finance items, and views audit logs."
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
        ),
    },
    "employee": {
        "name": "Employee",
        "description": "Standard workspace contributor with access to day-to-day operations.",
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
        ),
    },
}
