"""Role-aware cross-module dashboard analytics schemas."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from pydantic import BaseModel, Field

from nbos.schemas.crm import (
    CRMAnalyticsSummary,
    CRMDealRead,
    CRMInteractionRead,
    CRMLeadRead,
)
from nbos.schemas.erp import ERPOverviewSummary
from nbos.schemas.finance import (
    FinanceInvoiceRead,
    FinanceSummaryRead,
    FinanceTransactionRead,
)
from nbos.schemas.projects import ProjectRead
from nbos.schemas.tasks import TaskRead, TaskSummaryCounts


class TaskCompletionTrendPoint(BaseModel):
    date: str
    completed: int


class TaskDashboardSummary(BaseModel):
    counts: TaskSummaryCounts
    my_open_count: int
    my_due_today_count: int = 0
    my_upcoming_count: int = 0
    my_overdue_count: int = 0
    my_blocked_count: int = 0
    my_completed_count: int = 0
    recent_tasks: list[TaskRead]
    my_tasks: list[TaskRead] = Field(default_factory=list)
    overdue_tasks: list[TaskRead] = Field(default_factory=list)
    completion_trend: list[TaskCompletionTrendPoint] = Field(default_factory=list)


class DashboardMilestoneItem(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    project_code: str
    project_name: str
    title: str
    due_date: date | None
    status: str


class ProjectDashboardSummary(BaseModel):
    total_projects: int
    planned_projects: int = 0
    active_projects: int
    on_hold_projects: int = 0
    completed_projects: int
    cancelled_projects: int = 0
    delayed_projects_count: int = 0
    overdue_tasks_count: int
    overdue_milestones_count: int = 0
    average_progress_percent: int
    recent_projects: list[ProjectRead]
    upcoming_milestones: list[DashboardMilestoneItem] = Field(default_factory=list)


class CRMDashboardHighlights(BaseModel):
    followups_due_count: int = 0
    recent_leads: list[CRMLeadRead] = Field(default_factory=list)
    recent_deals: list[CRMDealRead] = Field(default_factory=list)
    recent_interactions: list[CRMInteractionRead] = Field(default_factory=list)


class FinanceDashboardHighlights(BaseModel):
    recent_transactions: list[FinanceTransactionRead] = Field(default_factory=list)
    outstanding_invoices: list[FinanceInvoiceRead] = Field(default_factory=list)


class DashboardAttentionItem(BaseModel):
    id: str
    kind: str
    severity: str
    module_code: str
    title: str
    subtitle: str
    meta: str
    href: str
    due_at: str | None = None


class DashboardActivityItem(BaseModel):
    id: str
    event: str
    entity_type: str
    entity_label: str
    actor_name: str
    outcome: str
    module_code: str
    href: str | None = None
    created_at: datetime


class DashboardSummaryRead(BaseModel):
    organization_id: uuid.UUID
    date_from: date | None = None
    date_to: date | None = None
    tasks: TaskDashboardSummary | None = None
    erp: ERPOverviewSummary | None = None
    crm: CRMAnalyticsSummary | None = None
    crm_highlights: CRMDashboardHighlights | None = None
    finance: FinanceSummaryRead | None = None
    finance_highlights: FinanceDashboardHighlights | None = None
    projects: ProjectDashboardSummary | None = None
    attention_items: list[DashboardAttentionItem] = Field(default_factory=list)
    recent_activity: list[DashboardActivityItem] = Field(default_factory=list)
