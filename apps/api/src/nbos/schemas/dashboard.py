"""Role-aware cross-module dashboard analytics schemas."""

from __future__ import annotations

import uuid
from datetime import date

from pydantic import BaseModel

from nbos.schemas.crm import CRMAnalyticsSummary
from nbos.schemas.erp import ERPOverviewSummary
from nbos.schemas.finance import FinanceSummaryRead
from nbos.schemas.projects import ProjectRead
from nbos.schemas.tasks import TaskRead, TaskSummaryCounts


class TaskDashboardSummary(BaseModel):
    counts: TaskSummaryCounts
    my_open_count: int
    recent_tasks: list[TaskRead]


class ProjectDashboardSummary(BaseModel):
    total_projects: int
    active_projects: int
    completed_projects: int
    overdue_tasks_count: int
    average_progress_percent: int
    recent_projects: list[ProjectRead]


class DashboardSummaryRead(BaseModel):
    organization_id: uuid.UUID
    date_from: date | None = None
    date_to: date | None = None
    tasks: TaskDashboardSummary | None = None
    erp: ERPOverviewSummary | None = None
    crm: CRMAnalyticsSummary | None = None
    finance: FinanceSummaryRead | None = None
    projects: ProjectDashboardSummary | None = None
