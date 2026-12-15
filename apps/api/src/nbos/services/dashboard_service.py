"""Cross-module dashboard summary service enforcing module enablement and RBAC."""

from __future__ import annotations

from datetime import date

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.core.errors import ValidationError
from nbos.db.models import Task
from nbos.db.repository import TenantContext
from nbos.schemas.dashboard import (
    DashboardSummaryRead,
    ProjectDashboardSummary,
    TaskDashboardSummary,
)
from nbos.services.crm_service import get_crm_analytics
from nbos.services.erp_service import get_erp_summary
from nbos.services.finance_service import get_finance_summary
from nbos.services.project_service import list_projects
from nbos.services.task_service import list_tasks


async def get_dashboard_summary(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    date_from: date | None = None,
    date_to: date | None = None,
) -> DashboardSummaryRead:
    if date_from is not None and date_to is not None and date_to < date_from:
        raise ValidationError("date_to must be on or after date_from.")

    tasks_summary: TaskDashboardSummary | None = None
    if (
        "tasks" in tenant.enabled_modules
        and "tasks.read" in tenant.permissions
    ):
        task_list = await list_tasks(session, tenant=tenant, view="all", limit=5, offset=0)
        my_open_count = int(
            (
                await session.execute(
                    select(func.count(Task.id)).where(
                        Task.organization_id == tenant.organization_id,
                        Task.assignee_user_id == tenant.user_id,
                        Task.status.notin_(("completed", "cancelled")),
                    )
                )
            ).scalar_one()
        )
        tasks_summary = TaskDashboardSummary(
            counts=task_list.summary,
            my_open_count=my_open_count,
            recent_tasks=task_list.items,
        )

    erp_summary = None
    if (
        "erp_core" in tenant.enabled_modules
        and "erp_core.read" in tenant.permissions
    ):
        erp_summary = await get_erp_summary(
            session, tenant=tenant, date_from=date_from, date_to=date_to
        )

    crm_summary = None
    if (
        "crm" in tenant.enabled_modules
        and "crm.read" in tenant.permissions
    ):
        crm_summary = await get_crm_analytics(session, tenant=tenant)

    finance_summary = None
    if (
        "finance" in tenant.enabled_modules
        and "finance.read" in tenant.permissions
    ):
        finance_summary = await get_finance_summary(
            session, tenant=tenant, date_from=date_from, date_to=date_to
        )

    projects_summary: ProjectDashboardSummary | None = None
    if (
        "projects" in tenant.enabled_modules
        and "projects.read" in tenant.permissions
    ):
        projects_list, total_projects = await list_projects(
            session, tenant=tenant, limit=200, offset=0
        )
        active_projects = sum(1 for p in projects_list if p.status == "active")
        completed_projects = sum(1 for p in projects_list if p.status == "completed")
        overdue_tasks_count = sum(p.overdue_tasks for p in projects_list)
        avg_progress = (
            round(sum(p.progress_percent for p in projects_list) / len(projects_list))
            if projects_list
            else 0
        )
        projects_summary = ProjectDashboardSummary(
            total_projects=total_projects,
            active_projects=active_projects,
            completed_projects=completed_projects,
            overdue_tasks_count=overdue_tasks_count,
            average_progress_percent=avg_progress,
            recent_projects=projects_list[:5],
        )

    return DashboardSummaryRead(
        organization_id=tenant.organization_id,
        date_from=date_from,
        date_to=date_to,
        tasks=tasks_summary,
        erp=erp_summary,
        crm=crm_summary,
        finance=finance_summary,
        projects=projects_summary,
    )
