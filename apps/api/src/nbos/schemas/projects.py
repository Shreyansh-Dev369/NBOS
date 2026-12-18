"""Project Management Pydantic schemas."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field

from nbos.schemas.tasks import TaskPriority, TaskRead

ProjectStatus = Literal[
    "planned", "active", "on_hold", "completed", "cancelled", "archived"
]
ProjectPriority = Literal["low", "medium", "high", "urgent"]
ProjectRole = Literal["lead", "contributor", "viewer"]


class ProjectCreate(BaseModel):
    code: str | None = Field(default=None, min_length=2, max_length=32)
    name: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=4000)
    status: ProjectStatus = "active"
    priority: ProjectPriority = "medium"
    owner_user_id: uuid.UUID | None = None
    customer_id: uuid.UUID | None = None
    source_deal_id: uuid.UUID | None = None
    erp_sale_id: uuid.UUID | None = None
    start_date: date | None = None
    target_end_date: date | None = None
    member_user_ids: list[uuid.UUID] = Field(default_factory=list)


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=180)
    description: str | None = Field(default=None, max_length=4000)
    status: ProjectStatus | None = None
    priority: ProjectPriority | None = None
    owner_user_id: uuid.UUID | None = None
    customer_id: uuid.UUID | None = None
    clear_customer: bool = False
    erp_sale_id: uuid.UUID | None = None
    clear_erp_sale: bool = False
    start_date: date | None = None
    clear_start_date: bool = False
    target_end_date: date | None = None
    clear_target_end_date: bool = False


class ProjectMemberAdd(BaseModel):
    user_id: uuid.UUID
    project_role: ProjectRole = "contributor"


class ProjectMemberUpdate(BaseModel):
    project_role: ProjectRole


class ProjectMemberRead(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    full_name: str
    email: str
    project_role: str
    added_at: datetime


class ProjectMilestoneCreate(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=2000)
    due_date: date | None = None
    owner_user_id: uuid.UUID | None = None


class ProjectMilestoneUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=180)
    description: str | None = Field(default=None, max_length=2000)
    status: Literal["open", "completed"] | None = None
    due_date: date | None = None
    clear_due_date: bool = False
    owner_user_id: uuid.UUID | None = None
    clear_owner: bool = False


class ProjectMilestoneRead(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    title: str
    description: str
    due_date: date | None
    status: str
    owner_user_id: uuid.UUID | None = None
    owner_name: str | None = None
    is_overdue: bool = False
    total_tasks: int = 0
    completed_tasks: int = 0
    completed_at: datetime | None
    created_at: datetime
    updated_at: datetime | None = None


class ProjectCommentCreate(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


class ProjectCommentUpdate(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


class ProjectCommentRead(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    author_user_id: uuid.UUID | None
    author_name: str
    body: str
    created_at: datetime
    updated_at: datetime | None = None
    is_edited: bool = False


class ProjectActivityRead(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    actor_user_id: uuid.UUID | None
    actor_name: str
    event_type: str
    summary: str
    metadata_json: dict[str, Any]
    created_at: datetime


class ProjectTaskCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=4000)
    status: Literal["todo", "in_progress", "in_review", "blocked"] = "todo"
    priority: TaskPriority = "medium"
    start_date: date | None = None
    due_at: datetime | None = None
    estimated_hours: Decimal | None = Field(
        default=None, ge=Decimal("0.00"), max_digits=6, decimal_places=2
    )
    assignee_user_id: uuid.UUID | None = None
    milestone_id: uuid.UUID | None = None
    label_ids: list[uuid.UUID] = Field(default_factory=list)


class ProjectLinkedInvoiceRead(BaseModel):
    id: uuid.UUID
    invoice_number: str
    issue_date: date
    due_date: date
    currency: str
    status: str
    total_amount: Decimal
    amount_paid: Decimal
    balance_due: Decimal
    is_overdue: bool


class ProjectFinancialContextRead(BaseModel):
    currency: str
    total_invoiced: Decimal
    total_paid: Decimal
    outstanding_balance: Decimal
    invoices: list[ProjectLinkedInvoiceRead]


class ProjectRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    code: str
    name: str
    description: str
    status: str
    priority: str = "medium"
    owner_user_id: uuid.UUID | None
    owner_name: str | None
    customer_id: uuid.UUID | None
    customer_name: str | None
    source_deal_id: uuid.UUID | None = None
    source_deal_title: str | None = None
    erp_sale_id: uuid.UUID | None = None
    erp_sale_reference: str | None = None
    erp_sale_status: str | None = None
    erp_sale_financial_status: str | None = None
    start_date: date | None
    target_end_date: date | None
    total_tasks: int
    completed_tasks: int
    overdue_tasks: int
    total_milestones: int
    completed_milestones: int
    overdue_milestones: int = 0
    member_count: int = 0
    is_delayed: bool = False
    progress_percent: int
    created_at: datetime
    updated_at: datetime


class ProjectDetailRead(ProjectRead):
    members: list[ProjectMemberRead]
    milestones: list[ProjectMilestoneRead]
    tasks: list[TaskRead]
    comments: list[ProjectCommentRead]
    activities: list[ProjectActivityRead]
    financial_context: ProjectFinancialContextRead | None = None


class ProjectOverviewMilestoneItem(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    project_code: str
    project_name: str
    title: str
    due_date: date | None
    status: str
    is_overdue: bool
    owner_name: str | None = None
    total_tasks: int = 0
    completed_tasks: int = 0


class ProjectOverviewSummary(BaseModel):
    total_projects: int
    planned_projects: int
    active_projects: int
    on_hold_projects: int
    completed_projects: int
    cancelled_projects: int
    archived_projects: int
    delayed_projects_count: int
    my_projects_count: int
    upcoming_deadlines_count: int
    overdue_tasks_count: int
    overdue_milestones_count: int
    average_progress_percent: int
    upcoming_milestones: list[ProjectOverviewMilestoneItem] = Field(default_factory=list)
    attention_projects: list[ProjectRead] = Field(default_factory=list)
    recent_activities: list[ProjectActivityRead] = Field(default_factory=list)
