"""Provider-independent internal Tool Registry with schemas, permissions, and risk tiers."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

from pydantic import BaseModel, Field

from nbos.db.repository import TenantContext

RiskTier = Literal[
    "read_only",
    "low_risk_write",
    "sensitive_write",
    "high_impact",
    "prohibited",
]


@dataclass(frozen=True)
class RegisteredTool:
    tool_id: str
    name: str
    description: str
    risk_level: RiskTier
    required_modules: tuple[str, ...]
    required_permission: str
    requires_approval: bool
    idempotent: bool
    input_model: type[BaseModel]


class _EmptyArgs(BaseModel):
    query: str = Field(default="", max_length=300)


class _EntityIdArgs(BaseModel):
    entity_id: str = Field(min_length=32, max_length=64)


class _TaskCreateToolArgs(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=4000)
    priority: Literal["low", "medium", "high", "urgent"] = "medium"
    assignee_user_id: str | None = None
    due_at: str | None = None


class _TaskUpdateToolArgs(BaseModel):
    task_id: str = Field(min_length=32, max_length=64)
    status: (
        Literal["todo", "in_progress", "in_review", "blocked", "completed", "cancelled"] | None
    ) = None
    priority: Literal["low", "medium", "high", "urgent"] | None = None
    assignee_user_id: str | None = None
    due_at: str | None = None


class _ProjectCreateToolArgs(BaseModel):
    name: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=4000)
    priority: Literal["low", "medium", "high", "urgent"] = "medium"
    customer_id: str | None = None
    start_date: str | None = None
    target_end_date: str | None = None


class _ProjectTaskCreateToolArgs(BaseModel):
    project_id: str = Field(min_length=32, max_length=64)
    title: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=4000)
    priority: Literal["low", "medium", "high", "urgent"] = "medium"
    assignee_user_id: str | None = None
    milestone_id: str | None = None


class _CrmFollowUpToolArgs(BaseModel):
    entity_type: Literal["lead", "contact", "company", "deal"]
    entity_id: str = Field(min_length=32, max_length=64)
    title: str = Field(min_length=2, max_length=200)
    priority: Literal["low", "medium", "high", "urgent"] = "medium"


class _CrmInteractionToolArgs(BaseModel):
    entity_type: Literal["lead", "contact", "company", "deal"]
    entity_id: str = Field(min_length=32, max_length=64)
    interaction_type: Literal["call", "email", "meeting", "note"] = "note"
    subject: str = Field(min_length=2, max_length=200)
    body: str = Field(default="", max_length=4000)


class _DraftInvoiceToolArgs(BaseModel):
    customer_id: str = Field(min_length=32, max_length=64)
    due_date: str
    notes: str = Field(default="", max_length=2000)


class _DraftCommToolArgs(BaseModel):
    entity_type: Literal["lead", "contact", "company", "deal"] | None = None
    entity_id: str | None = None
    recipient_name: str = Field(min_length=1, max_length=160)
    channel: Literal["email", "note"] = "email"
    subject: str = Field(min_length=2, max_length=200)
    body: str = Field(min_length=5, max_length=4000)


INTERNAL_TOOL_REGISTRY: tuple[RegisteredTool, ...] = (
    RegisteredTool(
        tool_id="get_workspace_overview",
        name="Workspace Overview",
        description="Retrieve server-computed dashboard metrics authorized for the caller.",
        risk_level="read_only",
        required_modules=(),
        required_permission="org.read",
        requires_approval=False,
        idempotent=True,
        input_model=_EmptyArgs,
    ),
    RegisteredTool(
        tool_id="search_customers",
        name="Search ERP Customers",
        description="Search customer records inside the ERP Core catalog.",
        risk_level="read_only",
        required_modules=("erp_core",),
        required_permission="erp_core.read",
        requires_approval=False,
        idempotent=True,
        input_model=_EmptyArgs,
    ),
    RegisteredTool(
        tool_id="get_customer_detail",
        name="Retrieve Customer Detail",
        description="Fetch a specific ERP customer and associated sales summary.",
        risk_level="read_only",
        required_modules=("erp_core",),
        required_permission="erp_core.read",
        requires_approval=False,
        idempotent=True,
        input_model=_EntityIdArgs,
    ),
    RegisteredTool(
        tool_id="get_crm_intelligence",
        name="CRM Pipeline & Leads",
        description="Retrieve CRM analytics, pipeline deals, and active leads.",
        risk_level="read_only",
        required_modules=("crm",),
        required_permission="crm.read",
        requires_approval=False,
        idempotent=True,
        input_model=_EmptyArgs,
    ),
    RegisteredTool(
        tool_id="get_crm_deal_detail",
        name="Retrieve CRM Deal Detail",
        description="Fetch detailed CRM deal context, stage, and interaction timeline.",
        risk_level="read_only",
        required_modules=("crm",),
        required_permission="crm.read",
        requires_approval=False,
        idempotent=True,
        input_model=_EntityIdArgs,
    ),
    RegisteredTool(
        tool_id="get_erp_operations",
        name="ERP Operations Summary",
        description="Retrieve products, stock counts, customers, and recent sales orders.",
        risk_level="read_only",
        required_modules=("erp_core",),
        required_permission="erp_core.read",
        requires_approval=False,
        idempotent=True,
        input_model=_EmptyArgs,
    ),
    RegisteredTool(
        tool_id="get_finance_intelligence",
        name="Finance Receivables Summary",
        description=(
            "Read-only server-computed invoice totals, AR balances, and recent ledger entries."
        ),
        risk_level="read_only",
        required_modules=("finance",),
        required_permission="finance.read",
        requires_approval=False,
        idempotent=True,
        input_model=_EmptyArgs,
    ),
    RegisteredTool(
        tool_id="get_invoice_detail",
        name="Retrieve Invoice Detail",
        description="Read-only invoice detail, line items, and recorded payments.",
        risk_level="read_only",
        required_modules=("finance",),
        required_permission="finance.read",
        requires_approval=False,
        idempotent=True,
        input_model=_EntityIdArgs,
    ),
    RegisteredTool(
        tool_id="get_projects_intelligence",
        name="Projects & Milestones Summary",
        description="Retrieve authorized projects, progress metrics, and overdue work counts.",
        risk_level="read_only",
        required_modules=("projects",),
        required_permission="projects.read",
        requires_approval=False,
        idempotent=True,
        input_model=_EmptyArgs,
    ),
    RegisteredTool(
        tool_id="get_project_detail",
        name="Retrieve Project Detail",
        description="Fetch full project milestones, tasks, and delivery status.",
        risk_level="read_only",
        required_modules=("projects",),
        required_permission="projects.read",
        requires_approval=False,
        idempotent=True,
        input_model=_EntityIdArgs,
    ),
    RegisteredTool(
        tool_id="get_tasks_intelligence",
        name="Tasks & Overdue Workload",
        description="Retrieve visible tasks, status counts, and overdue assignments.",
        risk_level="read_only",
        required_modules=("tasks",),
        required_permission="tasks.read",
        requires_approval=False,
        idempotent=True,
        input_model=_EmptyArgs,
    ),
    RegisteredTool(
        tool_id="get_task_detail",
        name="Retrieve Task Detail",
        description="Fetch single task status, dependencies, comments, and assignee metadata.",
        risk_level="read_only",
        required_modules=("tasks",),
        required_permission="tasks.read",
        requires_approval=False,
        idempotent=True,
        input_model=_EntityIdArgs,
    ),
    RegisteredTool(
        tool_id="search_knowledge_base",
        name="Search Knowledge Base (RAG)",
        description="Semantic and lexical retrieval over permission-filtered tenant documents.",
        risk_level="read_only",
        required_modules=("ai_assistant",),
        required_permission="ai.use",
        requires_approval=False,
        idempotent=True,
        input_model=_EmptyArgs,
    ),
    RegisteredTool(
        tool_id="create_task",
        name="Create Task",
        description="Propose creating an operational NBOS task (requires approval).",
        risk_level="low_risk_write",
        required_modules=("tasks",),
        required_permission="tasks.write",
        requires_approval=True,
        idempotent=True,
        input_model=_TaskCreateToolArgs,
    ),
    RegisteredTool(
        tool_id="update_task",
        name="Update Task",
        description="Propose updating status, priority, or assignee on an existing task.",
        risk_level="sensitive_write",
        required_modules=("tasks",),
        required_permission="tasks.write",
        requires_approval=True,
        idempotent=False,
        input_model=_TaskUpdateToolArgs,
    ),
    RegisteredTool(
        tool_id="create_project",
        name="Create Project",
        description="Propose creating a new delivery project (requires approval).",
        risk_level="sensitive_write",
        required_modules=("projects",),
        required_permission="projects.write",
        requires_approval=True,
        idempotent=True,
        input_model=_ProjectCreateToolArgs,
    ),
    RegisteredTool(
        tool_id="create_project_task",
        name="Create Project Task",
        description="Propose adding an execution task inside an authorized project.",
        risk_level="low_risk_write",
        required_modules=("projects", "tasks"),
        required_permission="projects.write",
        requires_approval=True,
        idempotent=True,
        input_model=_ProjectTaskCreateToolArgs,
    ),
    RegisteredTool(
        tool_id="create_crm_followup_task",
        name="Create CRM Follow-Up Task",
        description=(
            "Propose creating a CRM follow-up task linked to a lead, deal, contact, or company."
        ),
        risk_level="low_risk_write",
        required_modules=("crm", "tasks"),
        required_permission="crm.write",
        requires_approval=True,
        idempotent=True,
        input_model=_CrmFollowUpToolArgs,
    ),
    RegisteredTool(
        tool_id="add_crm_interaction",
        name="Log CRM Interaction",
        description="Propose adding an internal CRM note or activity entry.",
        risk_level="low_risk_write",
        required_modules=("crm",),
        required_permission="crm.write",
        requires_approval=True,
        idempotent=True,
        input_model=_CrmInteractionToolArgs,
    ),
    RegisteredTool(
        tool_id="draft_customer_communication",
        name="Prepare Communication Draft",
        description=(
            "Prepare an internal un-sent customer communication draft (never auto-sent externally)."
        ),
        risk_level="low_risk_write",
        required_modules=("crm",),
        required_permission="crm.write",
        requires_approval=True,
        idempotent=True,
        input_model=_DraftCommToolArgs,
    ),
    RegisteredTool(
        tool_id="create_draft_invoice",
        name="Stage Draft Invoice",
        description=(
            "Propose creating an unissued draft invoice strictly subject to Finance review."
        ),
        risk_level="sensitive_write",
        required_modules=("finance", "erp_core"),
        required_permission="finance.write",
        requires_approval=True,
        idempotent=True,
        input_model=_DraftInvoiceToolArgs,
    ),
    # ---- V2 Read-Only Intelligence Tools (No payroll execution; no sensitive HR PII!) ----
    RegisteredTool(
        tool_id="get_hrms_summary",
        name="HRMS Summary (Non-Sensitive)",
        description=(
            "Headcount, attendance, leave, and recruitment counts without personal PII or salary."
        ),
        risk_level="read_only",
        required_modules=("hrms",),
        required_permission="hr.employees.read",
        requires_approval=False,
        idempotent=True,
        input_model=_EmptyArgs,
    ),
    RegisteredTool(
        tool_id="get_inventory_insights",
        name="Inventory Health Insights",
        description="SKU stock levels, available/reserved/damaged counts, and low-stock alerts.",
        risk_level="read_only",
        required_modules=("inventory",),
        required_permission="inventory.read",
        requires_approval=False,
        idempotent=True,
        input_model=_EmptyArgs,
    ),
    RegisteredTool(
        tool_id="get_procurement_summary",
        name="Procurement & Supplier Risk Summary",
        description=(
            "Supplier performance, open/delayed POs, and spend derived strictly from DB rows."
        ),
        risk_level="read_only",
        required_modules=("procurement",),
        required_permission="procurement.read",
        requires_approval=False,
        idempotent=True,
        input_model=_EmptyArgs,
    ),
    RegisteredTool(
        tool_id="get_helpdesk_summary",
        name="Helpdesk Support Summary",
        description=(
            "Support ticket counts, escalations, and resolution metrics (no internal notes)."
        ),
        risk_level="read_only",
        required_modules=("helpdesk",),
        required_permission="helpdesk.read",
        requires_approval=False,
        idempotent=True,
        input_model=_EmptyArgs,
    ),
    RegisteredTool(
        tool_id="get_marketing_summary",
        name="Marketing Campaign Summary",
        description="Campaign budgets, recorded expenses, and CRM lead attribution metrics.",
        risk_level="read_only",
        required_modules=("marketing",),
        required_permission="marketing.read",
        requires_approval=False,
        idempotent=True,
        input_model=_EmptyArgs,
    ),
    RegisteredTool(
        tool_id="get_bi_executive_summary",
        name="Executive BI Summary",
        description="Permission-aware cross-module BI metrics across enabled modules.",
        risk_level="read_only",
        required_modules=("bi",),
        required_permission="bi.read",
        requires_approval=False,
        idempotent=True,
        input_model=_EmptyArgs,
    ),
)

TOOLS_BY_ID: dict[str, RegisteredTool] = {t.tool_id: t for t in INTERNAL_TOOL_REGISTRY}


def is_tool_permitted_for_tenant(tool: RegisteredTool, tenant: TenantContext) -> bool:
    if any(mod not in tenant.enabled_modules for mod in tool.required_modules):
        return False
    return tool.required_permission in tenant.permissions


def describe_tools_for_tenant(tenant: TenantContext) -> list[dict[str, Any]]:
    return [
        {
            "tool_id": tool.tool_id,
            "name": tool.name,
            "description": tool.description,
            "risk_level": tool.risk_level,
            "required_modules": list(tool.required_modules),
            "required_permission": tool.required_permission,
            "requires_approval": tool.requires_approval,
            "idempotent": tool.idempotent,
            "input_schema": tool.input_model.model_json_schema(),
            "allowed_for_caller": is_tool_permitted_for_tenant(tool, tenant),
        }
        for tool in INTERNAL_TOOL_REGISTRY
    ]
