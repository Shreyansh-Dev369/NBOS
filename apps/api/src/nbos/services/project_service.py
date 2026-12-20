"""Project Management service: lifecycle state machine, object-level RBAC, milestones, members."""

from __future__ import annotations

import secrets
import uuid
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import ColumnElement, asc, case, desc, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.core.errors import (
    AuthorizationError,
    ConflictError,
    NotFoundError,
    ValidationError,
)
from nbos.db.models import (
    CRMDeal,
    ERPCustomer,
    ERPSaleRecord,
    FinanceInvoice,
    Membership,
    Project,
    ProjectActivity,
    ProjectComment,
    ProjectMember,
    ProjectMilestone,
    Task,
    TaskLabelLink,
)
from nbos.db.repository import TenantContext, TenantScopedRepository
from nbos.schemas.projects import (
    ProjectActivityRead,
    ProjectCommentCreate,
    ProjectCommentRead,
    ProjectCommentUpdate,
    ProjectCreate,
    ProjectDetailRead,
    ProjectFinancialContextRead,
    ProjectLinkedInvoiceRead,
    ProjectMemberAdd,
    ProjectMemberRead,
    ProjectMemberUpdate,
    ProjectMilestoneCreate,
    ProjectMilestoneRead,
    ProjectMilestoneUpdate,
    ProjectOverviewMilestoneItem,
    ProjectOverviewSummary,
    ProjectRead,
    ProjectTaskCreate,
    ProjectUpdate,
)
from nbos.schemas.tasks import TaskCreate, TaskNotificationSyncResponse, TaskRead
from nbos.services._helpers import as_utc, escape_like, money, org_today
from nbos.services.audit_service import record_audit_event
from nbos.services.notification_service import create_notification_if_absent
from nbos.services.task_service import (
    _to_task_read,
    batch_task_extras,
    create_task_internal,
)
from nbos.services.workflow_service import dispatch_workflow_event

_CLOSED_PROJECT_STATUSES = frozenset({"completed", "cancelled", "archived"})
_VALID_PROJECT_TRANSITIONS: dict[str, frozenset[str]] = {
    "planned": frozenset({"active", "on_hold", "cancelled", "archived"}),
    "active": frozenset({"planned", "on_hold", "completed", "cancelled", "archived"}),
    "on_hold": frozenset({"planned", "active", "completed", "cancelled", "archived"}),
    "completed": frozenset({"active", "archived"}),
    "cancelled": frozenset({"planned", "active", "archived"}),
    "archived": frozenset({"planned", "active"}),
}


async def _ensure_org_member(
    session: AsyncSession, *, organization_id: uuid.UUID, user_id: uuid.UUID
) -> None:
    member = (
        await session.execute(
            select(Membership).where(
                Membership.organization_id == organization_id,
                Membership.user_id == user_id,
                Membership.status == "active",
            )
        )
    ).scalar_one_or_none()
    if member is None:
        raise ValidationError("User must be an active member of this organization.")


def accessible_project_clause(tenant: TenantContext) -> ColumnElement[bool] | None:
    """Return SQL filter restricting project visibility when caller lacks `projects.manage`."""
    if "projects.manage" in tenant.permissions:
        return None
    member_project_ids = select(ProjectMember.project_id).where(
        ProjectMember.organization_id == tenant.organization_id,
        ProjectMember.user_id == tenant.user_id,
    )
    return or_(
        Project.owner_user_id == tenant.user_id,
        Project.id.in_(member_project_ids),
    )


async def _compute_project_metrics(
    session: AsyncSession,
    *,
    organization_id: uuid.UUID,
    projects: list[Project],
    org_timezone: str,
) -> dict[uuid.UUID, tuple[int, int, int, int, int, int, int, int, bool]]:
    """Compute (tot_t, done_t, over_t, tot_m, done_m, over_m, mem_cnt, progress, is_delayed)."""
    if not projects:
        return {}
    project_ids = [p.id for p in projects]
    now = datetime.now(UTC)
    today = org_today(org_timezone, now_utc=now)

    tasks = (
        await session.execute(
            select(Task.project_id, Task.status, Task.due_at).where(
                Task.organization_id == organization_id,
                Task.project_id.in_(project_ids),
            )
        )
    ).all()
    milestones = (
        await session.execute(
            select(
                ProjectMilestone.project_id,
                ProjectMilestone.status,
                ProjectMilestone.due_date,
            ).where(
                ProjectMilestone.organization_id == organization_id,
                ProjectMilestone.project_id.in_(project_ids),
            )
        )
    ).all()
    members_rows = (
        await session.execute(
            select(ProjectMember.project_id, func.count(ProjectMember.id))
            .where(
                ProjectMember.organization_id == organization_id,
                ProjectMember.project_id.in_(project_ids),
            )
            .group_by(ProjectMember.project_id)
        )
    ).all()
    member_counts = {pid: int(cnt) for pid, cnt in members_rows}

    metrics: dict[uuid.UUID, tuple[int, int, int, int, int, int, int, int, bool]] = {}
    for proj in projects:
        pid = proj.id
        p_tasks = [t for t in tasks if t.project_id == pid and t.status != "cancelled"]
        tot_t = len(p_tasks)
        done_t = sum(1 for t in p_tasks if t.status == "completed")
        over_t = sum(
            1
            for t in p_tasks
            if t.due_at is not None
            and (as_utc(t.due_at) or now) < now
            and t.status != "completed"
        )
        p_ms = [m for m in milestones if m.project_id == pid]
        tot_m = len(p_ms)
        done_m = sum(1 for m in p_ms if m.status == "completed")
        over_m = sum(
            1
            for m in p_ms
            if m.status != "completed" and m.due_date is not None and m.due_date < today
        )

        if tot_t > 0:
            progress = round((done_t / tot_t) * 100)
        elif tot_m > 0:
            progress = round((done_m / tot_m) * 100)
        else:
            progress = 0

        is_delayed = proj.status not in _CLOSED_PROJECT_STATUSES and (
            (proj.target_end_date is not None and proj.target_end_date < today)
            or over_t > 0
            or over_m > 0
        )

        metrics[pid] = (
            tot_t,
            done_t,
            over_t,
            tot_m,
            done_m,
            over_m,
            member_counts.get(pid, 0),
            progress,
            is_delayed,
        )
    return metrics


def _to_project_read(
    project: Project,
    metric: tuple[int, int, int, int, int, int, int, int, bool],
    *,
    tenant: TenantContext,
) -> ProjectRead:
    (
        tot_t,
        done_t,
        over_t,
        tot_m,
        done_m,
        over_m,
        mem_cnt,
        progress,
        is_delayed,
    ) = metric
    can_read_crm = "crm" in tenant.enabled_modules and "crm.read" in tenant.permissions
    can_read_erp = (
        "erp_core" in tenant.enabled_modules and "erp_core.read" in tenant.permissions
    )
    return ProjectRead(
        id=project.id,
        organization_id=project.organization_id,
        code=project.code,
        name=project.name,
        description=project.description,
        status=project.status,
        priority=project.priority,
        owner_user_id=project.owner_user_id,
        owner_name=project.owner.full_name if project.owner else None,
        customer_id=project.customer_id,
        customer_name=project.customer.name if project.customer else None,
        source_deal_id=project.source_deal_id if can_read_crm else None,
        source_deal_title=(
            project.source_deal.title
            if can_read_crm and project.source_deal
            else None
        ),
        erp_sale_id=project.erp_sale_id if can_read_erp else None,
        erp_sale_reference=(
            project.erp_sale.reference_number
            if can_read_erp and project.erp_sale
            else None
        ),
        erp_sale_status=(
            project.erp_sale.status if can_read_erp and project.erp_sale else None
        ),
        erp_sale_financial_status=(
            project.erp_sale.financial_status
            if can_read_erp and project.erp_sale
            else None
        ),
        start_date=project.start_date,
        target_end_date=project.target_end_date,
        total_tasks=tot_t,
        completed_tasks=done_t,
        overdue_tasks=over_t,
        total_milestones=tot_m,
        completed_milestones=done_m,
        overdue_milestones=over_m,
        member_count=mem_cnt,
        is_delayed=is_delayed,
        progress_percent=progress,
        created_at=project.created_at,
        updated_at=project.updated_at,
    )


def _project_list_options() -> tuple[object, ...]:
    return (
        selectinload(Project.owner),
        selectinload(Project.customer),
        selectinload(Project.source_deal),
        selectinload(Project.erp_sale),
    )


async def _require_project_access(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    project_id: uuid.UUID,
    require_write: bool = False,
) -> Project:
    stmt = (
        select(Project)
        .where(
            Project.id == project_id,
            Project.organization_id == tenant.organization_id,
        )
        .options(
            *_project_list_options(),  # type: ignore[arg-type]
            selectinload(Project.members).selectinload(ProjectMember.user),
            selectinload(Project.milestones).selectinload(ProjectMilestone.owner),
            selectinload(Project.comments).selectinload(ProjectComment.author),
            selectinload(Project.activities).selectinload(ProjectActivity.actor),
        )
    )
    project = (await session.execute(stmt)).scalar_one_or_none()
    if project is None:
        raise NotFoundError("Project was not found.")

    is_manager = "projects.manage" in tenant.permissions
    is_owner = project.owner_user_id == tenant.user_id
    membership = next(
        (m for m in project.members if m.user_id == tenant.user_id), None
    )

    if not (is_manager or is_owner or membership is not None):
        raise AuthorizationError("You do not have membership access to this project.")

    if (
        require_write
        and not (is_manager or is_owner)
        and membership is not None
        and membership.project_role == "viewer"
    ):
        raise AuthorizationError("Project viewers do not have edit permissions.")

    return project


def _apply_project_filters(
    *,
    tenant: TenantContext,
    status: str | None = None,
    priority: str | None = None,
    owner_user_id: uuid.UUID | None = None,
    member_user_id: uuid.UUID | None = None,
    customer_id: uuid.UUID | None = None,
    source_deal_id: uuid.UUID | None = None,
    erp_sale_id: uuid.UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    my_only: bool = False,
    search: str | None = None,
) -> list[ColumnElement[bool]]:
    if date_from is not None and date_to is not None and date_to < date_from:
        raise ValidationError("date_to must be on or after date_from.")

    filters: list[ColumnElement[bool]] = [
        Project.organization_id == tenant.organization_id
    ]
    vis_clause = accessible_project_clause(tenant)
    if vis_clause is not None:
        filters.append(vis_clause)

    if status:
        filters.append(Project.status == status)
    if priority:
        filters.append(Project.priority == priority)
    if owner_user_id is not None:
        filters.append(Project.owner_user_id == owner_user_id)
    if member_user_id is not None:
        mem_sub = select(ProjectMember.project_id).where(
            ProjectMember.organization_id == tenant.organization_id,
            ProjectMember.user_id == member_user_id,
        )
        filters.append(
            or_(
                Project.owner_user_id == member_user_id,
                Project.id.in_(mem_sub),
            )
        )
    if my_only:
        my_sub = select(ProjectMember.project_id).where(
            ProjectMember.organization_id == tenant.organization_id,
            ProjectMember.user_id == tenant.user_id,
        )
        filters.append(
            or_(
                Project.owner_user_id == tenant.user_id,
                Project.id.in_(my_sub),
            )
        )
    if customer_id is not None:
        filters.append(Project.customer_id == customer_id)
    if source_deal_id is not None:
        filters.append(Project.source_deal_id == source_deal_id)
    if erp_sale_id is not None:
        filters.append(Project.erp_sale_id == erp_sale_id)
    if date_from is not None:
        start_dt = datetime.combine(date_from, time.min, tzinfo=UTC)
        filters.append(
            or_(
                Project.target_end_date >= date_from,
                Project.start_date >= date_from,
                Project.created_at >= start_dt,
            )
        )
    if date_to is not None:
        end_dt = datetime.combine(date_to, time.max, tzinfo=UTC)
        filters.append(
            or_(
                Project.start_date <= date_to,
                Project.target_end_date <= date_to,
                Project.created_at <= end_dt,
            )
        )
    if search and search.strip():
        pat = f"%{escape_like(search.strip())}%"
        filters.append(
            or_(
                Project.name.ilike(pat, escape="\\"),
                Project.code.ilike(pat, escape="\\"),
                Project.description.ilike(pat, escape="\\"),
            )
        )
    return filters


async def list_projects(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    status: str | None = None,
    priority: str | None = None,
    owner_user_id: uuid.UUID | None = None,
    member_user_id: uuid.UUID | None = None,
    customer_id: uuid.UUID | None = None,
    source_deal_id: uuid.UUID | None = None,
    erp_sale_id: uuid.UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    my_only: bool = False,
    delayed_only: bool = False,
    search: str | None = None,
    sort_by: str = "created_at",
    sort_dir: str = "desc",
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[ProjectRead], int]:
    filters = _apply_project_filters(
        tenant=tenant,
        status=status,
        priority=priority,
        owner_user_id=owner_user_id,
        member_user_id=member_user_id,
        customer_id=customer_id,
        source_deal_id=source_deal_id,
        erp_sale_id=erp_sale_id,
        date_from=date_from,
        date_to=date_to,
        my_only=my_only,
        search=search,
    )

    priority_rank = case(
        (Project.priority == "urgent", 4),
        (Project.priority == "high", 3),
        (Project.priority == "medium", 2),
        else_=1,
    )
    sort_columns = {
        "created_at": Project.created_at,
        "updated_at": Project.updated_at,
        "target_end_date": Project.target_end_date,
        "priority": priority_rank,
        "name": Project.name,
        "status": Project.status,
    }
    sort_col = sort_columns.get(sort_by, Project.created_at)
    order_expr = asc(sort_col) if sort_dir == "asc" else desc(sort_col)

    stmt = (
        select(Project)
        .where(*filters)
        .options(*_project_list_options())  # type: ignore[arg-type]
        .order_by(order_expr)
    )

    if delayed_only:
        # Must compute derived delayed status accurately across matching projects
        all_rows = (await session.execute(stmt)).scalars().all()
        metrics = await _compute_project_metrics(
            session,
            organization_id=tenant.organization_id,
            projects=list(all_rows),
            org_timezone=tenant.organization_timezone,
        )
        all_reads = [
            _to_project_read(
                p,
                metrics.get(p.id, (0, 0, 0, 0, 0, 0, 0, 0, False)),
                tenant=tenant,
            )
            for p in all_rows
        ]
        delayed_reads = [pr for pr in all_reads if pr.is_delayed]
        return delayed_reads[offset : offset + limit], len(delayed_reads)

    count_stmt = select(func.count(Project.id)).where(*filters)
    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (
        await session.execute(stmt.limit(limit).offset(offset))
    ).scalars().all()

    metrics = await _compute_project_metrics(
        session,
        organization_id=tenant.organization_id,
        projects=list(rows),
        org_timezone=tenant.organization_timezone,
    )
    return [
        _to_project_read(
            p,
            metrics.get(p.id, (0, 0, 0, 0, 0, 0, 0, 0, False)),
            tenant=tenant,
        )
        for p in rows
    ], total


async def get_project_overview(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    date_from: date | None = None,
    date_to: date | None = None,
    priority: str | None = None,
    owner_user_id: uuid.UUID | None = None,
    member_user_id: uuid.UUID | None = None,
    customer_id: uuid.UUID | None = None,
) -> ProjectOverviewSummary:
    filters = _apply_project_filters(
        tenant=tenant,
        priority=priority,
        owner_user_id=owner_user_id,
        member_user_id=member_user_id,
        customer_id=customer_id,
        date_from=date_from,
        date_to=date_to,
    )
    projects = (
        await session.execute(
            select(Project)
            .where(*filters)
            .options(*_project_list_options())  # type: ignore[arg-type]
            .order_by(Project.updated_at.desc())
        )
    ).scalars().all()

    metrics = await _compute_project_metrics(
        session,
        organization_id=tenant.organization_id,
        projects=list(projects),
        org_timezone=tenant.organization_timezone,
    )
    reads = [
        _to_project_read(
            p,
            metrics.get(p.id, (0, 0, 0, 0, 0, 0, 0, 0, False)),
            tenant=tenant,
        )
        for p in projects
    ]
    proj_ids = [p.id for p in projects]
    today = org_today(tenant.organization_timezone)
    deadline_window = today + timedelta(days=14)

    my_proj_ids: set[uuid.UUID] = set()
    if proj_ids:
        my_mem_rows = (
            await session.execute(
                select(ProjectMember.project_id).where(
                    ProjectMember.organization_id == tenant.organization_id,
                    ProjectMember.user_id == tenant.user_id,
                    ProjectMember.project_id.in_(proj_ids),
                )
            )
        ).scalars().all()
        my_proj_ids = set(my_mem_rows)

    my_projects_count = sum(
        1 for p in projects if p.owner_user_id == tenant.user_id or p.id in my_proj_ids
    )
    upcoming_deadlines_count = sum(
        1
        for p in projects
        if p.status not in _CLOSED_PROJECT_STATUSES
        and p.target_end_date is not None
        and today <= p.target_end_date <= deadline_window
    )

    upcoming_milestones: list[ProjectOverviewMilestoneItem] = []
    recent_activities: list[ProjectActivityRead] = []
    if proj_ids:
        proj_lookup = {p.id: p for p in projects}
        ms_rows = (
            await session.execute(
                select(ProjectMilestone)
                .where(
                    ProjectMilestone.organization_id == tenant.organization_id,
                    ProjectMilestone.project_id.in_(proj_ids),
                    ProjectMilestone.status == "open",
                )
                .options(selectinload(ProjectMilestone.owner))
                .order_by(ProjectMilestone.due_date.asc(), ProjectMilestone.created_at.asc())
                .limit(10)
            )
        ).scalars().all()
        ms_ids = [ms.id for ms in ms_rows]
        ms_task_counts: dict[uuid.UUID, tuple[int, int]] = {}
        if ms_ids:
            ms_tasks = (
                await session.execute(
                    select(Task.milestone_id, Task.status).where(
                        Task.organization_id == tenant.organization_id,
                        Task.milestone_id.in_(ms_ids),
                        Task.status != "cancelled",
                    )
                )
            ).all()
            for mid, tst in ms_tasks:
                if mid is None:
                    continue
                tot, done = ms_task_counts.get(mid, (0, 0))
                ms_task_counts[mid] = (tot + 1, done + (1 if tst == "completed" else 0))

        for ms in ms_rows:
            proj = proj_lookup.get(ms.project_id)
            if proj is None:
                continue
            mtot, mdone = ms_task_counts.get(ms.id, (0, 0))
            upcoming_milestones.append(
                ProjectOverviewMilestoneItem(
                    id=ms.id,
                    project_id=ms.project_id,
                    project_code=proj.code,
                    project_name=proj.name,
                    title=ms.title,
                    due_date=ms.due_date,
                    status=ms.status,
                    is_overdue=ms.due_date is not None and ms.due_date < today,
                    owner_name=ms.owner.full_name if ms.owner else None,
                    total_tasks=mtot,
                    completed_tasks=mdone,
                )
            )

        act_rows = (
            await session.execute(
                select(ProjectActivity)
                .where(
                    ProjectActivity.organization_id == tenant.organization_id,
                    ProjectActivity.project_id.in_(proj_ids),
                )
                .options(selectinload(ProjectActivity.actor))
                .order_by(ProjectActivity.created_at.desc())
                .limit(12)
            )
        ).scalars().all()
        recent_activities = [
            ProjectActivityRead(
                id=a.id,
                project_id=a.project_id,
                actor_user_id=a.actor_user_id,
                actor_name=a.actor.full_name if a.actor else "System",
                event_type=a.event_type,
                summary=a.summary,
                metadata_json=a.metadata_json,
                created_at=a.created_at,
            )
            for a in act_rows
        ]

    attention_projects = [
        r
        for r in reads
        if r.status not in _CLOSED_PROJECT_STATUSES
        and (
            r.is_delayed
            or r.overdue_tasks > 0
            or r.overdue_milestones > 0
            or r.priority == "urgent"
        )
    ][:8]

    avg_progress = (
        round(sum(r.progress_percent for r in reads) / len(reads)) if reads else 0
    )

    return ProjectOverviewSummary(
        total_projects=len(reads),
        planned_projects=sum(1 for r in reads if r.status == "planned"),
        active_projects=sum(1 for r in reads if r.status == "active"),
        on_hold_projects=sum(1 for r in reads if r.status == "on_hold"),
        completed_projects=sum(1 for r in reads if r.status == "completed"),
        cancelled_projects=sum(1 for r in reads if r.status == "cancelled"),
        archived_projects=sum(1 for r in reads if r.status == "archived"),
        delayed_projects_count=sum(1 for r in reads if r.is_delayed),
        my_projects_count=my_projects_count,
        upcoming_deadlines_count=upcoming_deadlines_count,
        overdue_tasks_count=sum(r.overdue_tasks for r in reads),
        overdue_milestones_count=sum(r.overdue_milestones for r in reads),
        average_progress_percent=avg_progress,
        upcoming_milestones=upcoming_milestones,
        attention_projects=attention_projects,
        recent_activities=recent_activities,
    )


async def create_project_internal(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: ProjectCreate,
    ip_address: str,
) -> Project:
    """Create a project inside the active DB transaction (reused by Deal-to-Project handoff)."""
    if (
        payload.start_date
        and payload.target_end_date
        and payload.target_end_date < payload.start_date
    ):
        raise ValidationError("Target end date cannot precede start date.")

    owner_id = payload.owner_user_id or tenant.user_id
    await _ensure_org_member(
        session, organization_id=tenant.organization_id, user_id=owner_id
    )

    customer_id = payload.customer_id
    if payload.erp_sale_id is not None:
        sale = await TenantScopedRepository(session, ERPSaleRecord).get_by_id(
            tenant, payload.erp_sale_id
        )
        if sale is None:
            raise ValidationError("ERP sale record does not belong to this organization.")
        if customer_id is None:
            customer_id = sale.customer_id
        elif sale.customer_id != customer_id:
            raise ValidationError(
                "Selected ERP sale record belongs to a different customer."
            )

    if (
        customer_id is not None
        and await TenantScopedRepository(session, ERPCustomer).get_by_id(
            tenant, customer_id
        )
        is None
    ):
        raise ValidationError("Customer does not belong to this organization.")

    if payload.source_deal_id is not None:
        deal = await TenantScopedRepository(session, CRMDeal).get_by_id(
            tenant, payload.source_deal_id
        )
        if deal is None:
            raise ValidationError("Deal does not belong to this organization.")
        existing_for_deal = (
            await session.execute(
                select(Project.id).where(
                    Project.organization_id == tenant.organization_id,
                    Project.source_deal_id == payload.source_deal_id,
                )
            )
        ).scalar_one_or_none()
        if existing_for_deal is not None:
            raise ConflictError("A project has already been created from this deal.")

    code = (
        (payload.code or f"PRJ-{secrets.token_hex(3).upper()}").strip().upper()
    )
    dup = (
        await session.execute(
            select(Project).where(
                Project.organization_id == tenant.organization_id,
                Project.code == code,
            )
        )
    ).scalar_one_or_none()
    if dup is not None:
        raise ConflictError(f"Project code '{code}' already exists.")

    project = Project(
        organization_id=tenant.organization_id,
        code=code,
        name=payload.name.strip(),
        description=payload.description.strip(),
        status=payload.status,
        priority=payload.priority,
        owner_user_id=owner_id,
        customer_id=customer_id,
        source_deal_id=payload.source_deal_id,
        erp_sale_id=payload.erp_sale_id,
        start_date=payload.start_date,
        target_end_date=payload.target_end_date,
        created_by_user_id=tenant.user_id,
    )
    session.add(project)
    await session.flush()

    session.add(
        ProjectMember(
            organization_id=tenant.organization_id,
            project_id=project.id,
            user_id=owner_id,
            project_role="lead",
        )
    )
    if owner_id != tenant.user_id:
        await create_notification_if_absent(
            session,
            organization_id=tenant.organization_id,
            recipient_user_id=owner_id,
            category="project",
            title=f"Assigned as project owner: {project.name}",
            body=f"Code: {code} · Priority: {project.priority}",
            action_url=f"/app/projects/{project.id}",
            required_permission="projects.read",
            dedup_key=f"project-owner:{project.id}:{owner_id}",
        )

    added_members: set[uuid.UUID] = {owner_id}
    for member_uid in payload.member_user_ids:
        if member_uid in added_members:
            continue
        await _ensure_org_member(
            session, organization_id=tenant.organization_id, user_id=member_uid
        )
        session.add(
            ProjectMember(
                organization_id=tenant.organization_id,
                project_id=project.id,
                user_id=member_uid,
                project_role="contributor",
            )
        )
        added_members.add(member_uid)
        if member_uid != tenant.user_id:
            await create_notification_if_absent(
                session,
                organization_id=tenant.organization_id,
                recipient_user_id=member_uid,
                category="project",
                title=f"Added to project: {project.name}",
                body="Role: contributor",
                action_url=f"/app/projects/{project.id}",
                required_permission="projects.read",
                dedup_key=f"project-member:{project.id}:{member_uid}",
            )

    session.add(
        ProjectActivity(
            organization_id=tenant.organization_id,
            project_id=project.id,
            actor_user_id=tenant.user_id,
            event_type="project.created",
            summary=f"Created project '{project.name}' ({code})",
            metadata_json={"status": project.status, "priority": project.priority},
        )
    )
    await record_audit_event(
        session,
        action="project.create",
        entity_type="project",
        entity_id=str(project.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"code": code, "priority": project.priority},
    )
    await dispatch_workflow_event(
        session,
        organization_id=tenant.organization_id,
        event_type="project.created",
        event_id=f"project.created:{project.id}",
        payload={
            "project_id": str(project.id),
            "code": code,
            "name": project.name,
            "priority": project.priority,
            "status": project.status,
            "owner_user_id": str(owner_id) if owner_id else None,
        },
        tenant=tenant,
    )
    return project


async def create_project(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: ProjectCreate,
    ip_address: str,
    commit: bool = True,
) -> ProjectDetailRead:
    project = await create_project_internal(
        session, tenant=tenant, payload=payload, ip_address=ip_address
    )
    if commit:
        await session.commit()
    else:
        await session.flush()
    return await get_project_detail(session, tenant=tenant, project_id=project.id)


async def _load_project_financial_context(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    project: Project,
) -> ProjectFinancialContextRead | None:
    if "finance" not in tenant.enabled_modules or "finance.read" not in tenant.permissions:
        return None
    if project.erp_sale_id is None and project.customer_id is None:
        return None

    stmt = select(FinanceInvoice).where(
        FinanceInvoice.organization_id == tenant.organization_id
    )
    if project.erp_sale_id is not None:
        stmt = stmt.where(FinanceInvoice.erp_sale_id == project.erp_sale_id)
    elif project.customer_id is not None:
        stmt = stmt.where(FinanceInvoice.customer_id == project.customer_id)

    invs = (
        await session.execute(
            stmt.order_by(FinanceInvoice.issue_date.desc(), FinanceInvoice.created_at.desc())
        )
    ).scalars().all()
    if not invs:
        return None

    today = org_today(tenant.organization_timezone)
    active_invs = [i for i in invs if i.status != "void"]
    currency = active_invs[0].currency if active_invs else invs[0].currency
    return ProjectFinancialContextRead(
        currency=currency,
        total_invoiced=money(sum((i.total_amount for i in active_invs), Decimal("0.00"))),
        total_paid=money(sum((i.amount_paid for i in active_invs), Decimal("0.00"))),
        outstanding_balance=money(
            sum((i.balance_due for i in active_invs), Decimal("0.00"))
        ),
        invoices=[
            ProjectLinkedInvoiceRead(
                id=i.id,
                invoice_number=i.invoice_number,
                issue_date=i.issue_date,
                due_date=i.due_date,
                currency=i.currency,
                status=i.status,
                total_amount=i.total_amount,
                amount_paid=i.amount_paid,
                balance_due=i.balance_due,
                is_overdue=(
                    i.status in {"issued", "partially_paid"}
                    and i.due_date < today
                    and i.balance_due > Decimal("0.00")
                ),
            )
            for i in invs[:12]
        ],
    )


async def get_project_detail(
    session: AsyncSession, *, tenant: TenantContext, project_id: uuid.UUID
) -> ProjectDetailRead:
    project = await _require_project_access(
        session, tenant=tenant, project_id=project_id
    )
    metrics = await _compute_project_metrics(
        session,
        organization_id=tenant.organization_id,
        projects=[project],
        org_timezone=tenant.organization_timezone,
    )
    tasks = (
        await session.execute(
            select(Task)
            .where(
                Task.organization_id == tenant.organization_id,
                Task.project_id == project.id,
            )
            .options(
                selectinload(Task.assignee),
                selectinload(Task.creator),
                selectinload(Task.project),
                selectinload(Task.milestone),
                selectinload(Task.parent_task),
                selectinload(Task.label_links).selectinload(TaskLabelLink.label),
            )
            .order_by(Task.created_at.desc())
        )
    ).scalars().all()

    task_ids = [t.id for t in tasks]
    sub_stats, blocked_ids = await batch_task_extras(
        session, organization_id=tenant.organization_id, task_ids=task_ids
    )

    today = org_today(tenant.organization_timezone)
    ms_task_counts: dict[uuid.UUID, tuple[int, int]] = {}
    for t in tasks:
        if t.milestone_id is None or t.status == "cancelled":
            continue
        tot, done = ms_task_counts.get(t.milestone_id, (0, 0))
        ms_task_counts[t.milestone_id] = (
            tot + 1,
            done + (1 if t.status == "completed" else 0),
        )

    financial_ctx = await _load_project_financial_context(
        session, tenant=tenant, project=project
    )

    base = _to_project_read(
        project,
        metrics.get(project.id, (0, 0, 0, 0, 0, 0, 0, 0, False)),
        tenant=tenant,
    )
    return ProjectDetailRead(
        **base.model_dump(),
        members=[
            ProjectMemberRead(
                id=m.id,
                user_id=m.user_id,
                full_name=m.user.full_name,
                email=m.user.email,
                project_role=m.project_role,
                added_at=m.added_at,
            )
            for m in project.members
        ],
        milestones=[
            ProjectMilestoneRead(
                id=ms.id,
                project_id=ms.project_id,
                title=ms.title,
                description=ms.description,
                due_date=ms.due_date,
                status=ms.status,
                owner_user_id=ms.owner_user_id,
                owner_name=ms.owner.full_name if ms.owner else None,
                is_overdue=(
                    ms.status != "completed"
                    and ms.due_date is not None
                    and ms.due_date < today
                ),
                total_tasks=ms_task_counts.get(ms.id, (0, 0))[0],
                completed_tasks=ms_task_counts.get(ms.id, (0, 0))[1],
                completed_at=ms.completed_at,
                created_at=ms.created_at,
                updated_at=ms.updated_at,
            )
            for ms in project.milestones
        ],
        tasks=[
            _to_task_read(
                t,
                subtask_stats=sub_stats,
                blocked_task_ids=blocked_ids,
                include_project_meta=True,
            )
            for t in tasks
        ],
        comments=[
            ProjectCommentRead(
                id=c.id,
                project_id=c.project_id,
                author_user_id=c.author_user_id,
                author_name=c.author.full_name if c.author else "System",
                body=c.body,
                created_at=c.created_at,
                updated_at=c.updated_at,
                is_edited=(
                    c.updated_at is not None
                    and (c.updated_at - c.created_at).total_seconds() > 1
                ),
            )
            for c in project.comments
        ],
        activities=[
            ProjectActivityRead(
                id=a.id,
                project_id=a.project_id,
                actor_user_id=a.actor_user_id,
                actor_name=a.actor.full_name if a.actor else "System",
                event_type=a.event_type,
                summary=a.summary,
                metadata_json=a.metadata_json,
                created_at=a.created_at,
            )
            for a in project.activities
        ],
        financial_context=financial_ctx,
    )


async def update_project(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    project_id: uuid.UUID,
    payload: ProjectUpdate,
    ip_address: str,
) -> ProjectDetailRead:
    project = await _require_project_access(
        session, tenant=tenant, project_id=project_id, require_write=True
    )

    old_status = project.status
    is_reopening = payload.status is not None and payload.status in {"planned", "active"}
    is_archiving = payload.status == "archived"

    if (
        old_status in _CLOSED_PROJECT_STATUSES
        and not is_reopening
        and not (
            is_archiving
            and payload.name is None
            and payload.description is None
            and payload.priority is None
            and payload.owner_user_id is None
            and payload.customer_id is None
            and not payload.clear_customer
            and payload.erp_sale_id is None
            and not payload.clear_erp_sale
            and payload.start_date is None
            and not payload.clear_start_date
            and payload.target_end_date is None
            and not payload.clear_target_end_date
        )
    ):
        raise ConflictError(
            f"Project '{project.code}' is {old_status}. "
            "Reopen it to Active or Planned before editing."
        )

    changes: list[str] = []

    if payload.status is not None and payload.status != old_status:
        allowed_next = _VALID_PROJECT_TRANSITIONS.get(old_status, frozenset())
        if payload.status not in allowed_next:
            raise ConflictError(
                f"Cannot transition project from '{old_status}' to '{payload.status}'."
            )
        project.status = payload.status
        changes.append(f"status:{old_status}->{payload.status}")

    if payload.name is not None and payload.name.strip() != project.name:
        project.name = payload.name.strip()
        changes.append("name")
    if payload.description is not None and payload.description.strip() != project.description:
        project.description = payload.description.strip()
        changes.append("description")
    if payload.priority is not None and payload.priority != project.priority:
        project.priority = payload.priority
        changes.append(f"priority->{payload.priority}")

    if payload.clear_start_date:
        if project.start_date is not None:
            project.start_date = None
            changes.append("start_date cleared")
    elif payload.start_date is not None and payload.start_date != project.start_date:
        project.start_date = payload.start_date
        changes.append("start_date")

    if payload.clear_target_end_date:
        if project.target_end_date is not None:
            project.target_end_date = None
            changes.append("target_end_date cleared")
    elif (
        payload.target_end_date is not None
        and payload.target_end_date != project.target_end_date
    ):
        project.target_end_date = payload.target_end_date
        changes.append("target_end_date")

    if (
        project.start_date is not None
        and project.target_end_date is not None
        and project.target_end_date < project.start_date
    ):
        raise ValidationError("Target end date cannot precede start date.")

    if payload.clear_customer:
        if project.customer_id is not None:
            project.customer_id = None
            changes.append("customer cleared")
    elif payload.customer_id is not None and payload.customer_id != project.customer_id:
        cust = await TenantScopedRepository(session, ERPCustomer).get_by_id(
            tenant, payload.customer_id
        )
        if cust is None:
            raise ValidationError("Customer does not belong to this organization.")
        project.customer_id = payload.customer_id
        changes.append("customer")

    if payload.clear_erp_sale:
        if project.erp_sale_id is not None:
            project.erp_sale_id = None
            changes.append("erp_sale cleared")
    elif payload.erp_sale_id is not None and payload.erp_sale_id != project.erp_sale_id:
        sale = await TenantScopedRepository(session, ERPSaleRecord).get_by_id(
            tenant, payload.erp_sale_id
        )
        if sale is None:
            raise ValidationError("ERP sale record does not belong to this organization.")
        if project.customer_id is None:
            project.customer_id = sale.customer_id
        elif project.customer_id != sale.customer_id:
            raise ValidationError(
                "Selected ERP sale record belongs to a different customer."
            )
        project.erp_sale_id = payload.erp_sale_id
        changes.append("erp_sale")

    if payload.owner_user_id is not None and payload.owner_user_id != project.owner_user_id:
        is_manager = "projects.manage" in tenant.permissions
        if not is_manager and project.owner_user_id != tenant.user_id:
            raise AuthorizationError(
                "Only the project owner or users with 'projects.manage' can reassign ownership."
            )
        await _ensure_org_member(
            session,
            organization_id=tenant.organization_id,
            user_id=payload.owner_user_id,
        )
        project.owner_user_id = payload.owner_user_id
        existing_mem = next(
            (m for m in project.members if m.user_id == payload.owner_user_id), None
        )
        if existing_mem is not None:
            existing_mem.project_role = "lead"
        else:
            session.add(
                ProjectMember(
                    organization_id=tenant.organization_id,
                    project_id=project.id,
                    user_id=payload.owner_user_id,
                    project_role="lead",
                )
            )
        if payload.owner_user_id != tenant.user_id:
            await create_notification_if_absent(
                session,
                organization_id=tenant.organization_id,
                recipient_user_id=payload.owner_user_id,
                category="project",
                title=f"Assigned as project owner: {project.name}",
                body=f"Code: {project.code}",
                action_url=f"/app/projects/{project.id}",
                required_permission="projects.read",
            )
        changes.append("owner")

    if changes:
        if payload.status is not None and payload.status != old_status:
            session.add(
                ProjectActivity(
                    organization_id=tenant.organization_id,
                    project_id=project.id,
                    actor_user_id=tenant.user_id,
                    event_type="project.status_changed",
                    summary=(
                        f"Changed status from '{old_status.replace('_', ' ')}' "
                        f"to '{project.status.replace('_', ' ')}'"
                    ),
                    metadata_json={"from": old_status, "to": project.status},
                )
            )
        other_changes = [c for c in changes if not c.startswith("status:")]
        if other_changes:
            session.add(
                ProjectActivity(
                    organization_id=tenant.organization_id,
                    project_id=project.id,
                    actor_user_id=tenant.user_id,
                    event_type="project.updated",
                    summary=f"Updated {', '.join(other_changes)}",
                    metadata_json={"changes": other_changes},
                )
            )
        await record_audit_event(
            session,
            action="project.update",
            entity_type="project",
            entity_id=str(project.id),
            organization_id=tenant.organization_id,
            actor_user_id=tenant.user_id,
            ip_address=ip_address,
            metadata={"changes": changes},
        )
        await session.commit()

    return await get_project_detail(session, tenant=tenant, project_id=project.id)


async def delete_project(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    project_id: uuid.UUID,
    ip_address: str,
) -> None:
    project = await _require_project_access(
        session, tenant=tenant, project_id=project_id, require_write=True
    )
    is_manager = "projects.manage" in tenant.permissions
    if not is_manager and project.owner_user_id != tenant.user_id:
        raise AuthorizationError(
            "Only project owners or project managers can delete a project."
        )

    code = project.code
    name = project.name
    # Detach linked shared tasks cleanly before deleting project
    await session.execute(
        update(Task)
        .where(
            Task.organization_id == tenant.organization_id,
            Task.project_id == project.id,
        )
        .values(project_id=None, milestone_id=None)
    )
    await session.delete(project)
    await record_audit_event(
        session,
        action="project.delete",
        entity_type="project",
        entity_id=str(project_id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"code": code, "name": name},
    )
    await session.commit()


async def add_project_member(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    project_id: uuid.UUID,
    payload: ProjectMemberAdd,
    ip_address: str,
    audit_action: str = "project.member.add",
) -> ProjectMemberRead:
    project = await _require_project_access(
        session, tenant=tenant, project_id=project_id, require_write=True
    )
    if project.status in _CLOSED_PROJECT_STATUSES:
        raise ConflictError(
            f"Project '{project.code}' is {project.status}. Reopen it before modifying members."
        )
    await _ensure_org_member(
        session, organization_id=tenant.organization_id, user_id=payload.user_id
    )
    existing = next((m for m in project.members if m.user_id == payload.user_id), None)
    if existing is not None:
        if (
            project.owner_user_id == payload.user_id
            and payload.project_role != "lead"
        ):
            raise ConflictError(
                "Transfer project ownership before changing the owner's lead role."
            )
        old_role = existing.project_role
        existing.project_role = payload.project_role
        member = existing
        changed = old_role != payload.project_role
    else:
        member = ProjectMember(
            organization_id=tenant.organization_id,
            project_id=project.id,
            user_id=payload.user_id,
            project_role=payload.project_role,
        )
        session.add(member)
        await session.flush()
        changed = True

    if changed:
        session.add(
            ProjectActivity(
                organization_id=tenant.organization_id,
                project_id=project.id,
                actor_user_id=tenant.user_id,
                event_type="project.member_added",
                summary=f"Assigned member role '{payload.project_role}'",
                metadata_json={
                    "user_id": str(payload.user_id),
                    "role": payload.project_role,
                },
            )
        )
        if payload.user_id != tenant.user_id:
            await create_notification_if_absent(
                session,
                organization_id=tenant.organization_id,
                recipient_user_id=payload.user_id,
                category="project",
                title=f"Added to project: {project.name}",
                body=f"Role: {payload.project_role}",
                action_url=f"/app/projects/{project.id}",
                required_permission="projects.read",
            )
        await record_audit_event(
            session,
            action=audit_action,
            entity_type="project",
            entity_id=str(project.id),
            organization_id=tenant.organization_id,
            actor_user_id=tenant.user_id,
            ip_address=ip_address,
            metadata={"user_id": str(payload.user_id), "role": payload.project_role},
        )
        await session.commit()

    loaded = (
        await session.execute(
            select(ProjectMember)
            .where(ProjectMember.id == member.id)
            .options(selectinload(ProjectMember.user))
        )
    ).scalar_one()
    return ProjectMemberRead(
        id=loaded.id,
        user_id=loaded.user_id,
        full_name=loaded.user.full_name,
        email=loaded.user.email,
        project_role=loaded.project_role,
        added_at=loaded.added_at,
    )


async def update_project_member(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    project_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: ProjectMemberUpdate,
    ip_address: str,
) -> ProjectMemberRead:
    return await add_project_member(
        session,
        tenant=tenant,
        project_id=project_id,
        payload=ProjectMemberAdd(user_id=user_id, project_role=payload.project_role),
        ip_address=ip_address,
        audit_action="project.member.update",
    )


async def remove_project_member(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    project_id: uuid.UUID,
    user_id: uuid.UUID,
    ip_address: str,
) -> None:
    project = await _require_project_access(
        session, tenant=tenant, project_id=project_id, require_write=True
    )
    if project.status in _CLOSED_PROJECT_STATUSES:
        raise ConflictError(
            f"Project '{project.code}' is {project.status}. Reopen it before modifying members."
        )
    if project.owner_user_id == user_id:
        raise ConflictError(
            "Transfer project ownership before removing the current project owner."
        )
    member = next((m for m in project.members if m.user_id == user_id), None)
    if member is None:
        raise NotFoundError("Project member was not found.")

    member_name = member.user.full_name if member.user else str(user_id)
    await session.delete(member)
    session.add(
        ProjectActivity(
            organization_id=tenant.organization_id,
            project_id=project.id,
            actor_user_id=tenant.user_id,
            event_type="project.member_removed",
            summary=f"Removed {member_name} from project",
            metadata_json={"user_id": str(user_id)},
        )
    )
    if user_id != tenant.user_id:
        await create_notification_if_absent(
            session,
            organization_id=tenant.organization_id,
            recipient_user_id=user_id,
            category="project",
            title=f"Removed from project: {project.name}",
            body=f"Project code: {project.code}",
            action_url="/app/projects",
            required_permission="projects.read",
        )
    await record_audit_event(
        session,
        action="project.member.remove",
        entity_type="project",
        entity_id=str(project.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"user_id": str(user_id)},
    )
    await session.commit()


def _to_milestone_read(
    ms: ProjectMilestone,
    *,
    today: date,
    task_stats: tuple[int, int] = (0, 0),
) -> ProjectMilestoneRead:
    return ProjectMilestoneRead(
        id=ms.id,
        project_id=ms.project_id,
        title=ms.title,
        description=ms.description,
        due_date=ms.due_date,
        status=ms.status,
        owner_user_id=ms.owner_user_id,
        owner_name=ms.owner.full_name if ms.owner else None,
        is_overdue=(
            ms.status != "completed"
            and ms.due_date is not None
            and ms.due_date < today
        ),
        total_tasks=task_stats[0],
        completed_tasks=task_stats[1],
        completed_at=ms.completed_at,
        created_at=ms.created_at,
        updated_at=ms.updated_at,
    )


async def create_milestone(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    project_id: uuid.UUID,
    payload: ProjectMilestoneCreate,
    ip_address: str,
) -> ProjectMilestoneRead:
    project = await _require_project_access(
        session, tenant=tenant, project_id=project_id, require_write=True
    )
    if project.status in _CLOSED_PROJECT_STATUSES:
        raise ConflictError(
            f"Project '{project.code}' is {project.status}. Reopen it before adding milestones."
        )
    if payload.owner_user_id is not None:
        await _ensure_org_member(
            session, organization_id=tenant.organization_id, user_id=payload.owner_user_id
        )

    ms = ProjectMilestone(
        organization_id=tenant.organization_id,
        project_id=project.id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        due_date=payload.due_date,
        owner_user_id=payload.owner_user_id,
        status="open",
    )
    session.add(ms)
    await session.flush()
    session.add(
        ProjectActivity(
            organization_id=tenant.organization_id,
            project_id=project.id,
            actor_user_id=tenant.user_id,
            event_type="project.milestone_created",
            summary=f"Added milestone '{ms.title}'",
            metadata_json={"milestone_id": str(ms.id)},
        )
    )
    if ms.owner_user_id and ms.owner_user_id != tenant.user_id:
        await create_notification_if_absent(
            session,
            organization_id=tenant.organization_id,
            recipient_user_id=ms.owner_user_id,
            category="project",
            title=f"Assigned milestone: {ms.title}",
            body=f"Project: {project.name}",
            action_url=f"/app/projects/{project.id}",
            required_permission="projects.read",
        )
    await record_audit_event(
        session,
        action="project.milestone.create",
        entity_type="project_milestone",
        entity_id=str(ms.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
    )
    await session.commit()
    loaded = (
        await session.execute(
            select(ProjectMilestone)
            .where(ProjectMilestone.id == ms.id)
            .options(selectinload(ProjectMilestone.owner))
        )
    ).scalar_one()
    return _to_milestone_read(loaded, today=org_today(tenant.organization_timezone))


async def update_milestone(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    project_id: uuid.UUID,
    milestone_id: uuid.UUID,
    payload: ProjectMilestoneUpdate,
    ip_address: str = "",
) -> ProjectMilestoneRead:
    project = await _require_project_access(
        session, tenant=tenant, project_id=project_id, require_write=True
    )
    if project.status in _CLOSED_PROJECT_STATUSES:
        raise ConflictError(
            f"Project '{project.code}' is {project.status}. Reopen it before editing milestones."
        )
    ms = (
        await session.execute(
            select(ProjectMilestone)
            .where(
                ProjectMilestone.id == milestone_id,
                ProjectMilestone.project_id == project_id,
                ProjectMilestone.organization_id == tenant.organization_id,
            )
            .options(selectinload(ProjectMilestone.owner))
        )
    ).scalar_one_or_none()
    if ms is None:
        raise NotFoundError("Milestone was not found.")

    changes: list[str] = []
    old_status = ms.status
    if payload.title is not None and payload.title.strip() != ms.title:
        ms.title = payload.title.strip()
        changes.append("title")
    if payload.description is not None and payload.description.strip() != ms.description:
        ms.description = payload.description.strip()
        changes.append("description")
    if payload.clear_due_date:
        if ms.due_date is not None:
            ms.due_date = None
            changes.append("due_date cleared")
    elif payload.due_date is not None and payload.due_date != ms.due_date:
        ms.due_date = payload.due_date
        changes.append("due_date")

    if payload.clear_owner:
        if ms.owner_user_id is not None:
            ms.owner_user_id = None
            changes.append("owner cleared")
    elif payload.owner_user_id is not None and payload.owner_user_id != ms.owner_user_id:
        await _ensure_org_member(
            session, organization_id=tenant.organization_id, user_id=payload.owner_user_id
        )
        ms.owner_user_id = payload.owner_user_id
        changes.append("owner")

    if payload.status is not None and payload.status != old_status:
        ms.status = payload.status
        ms.completed_at = datetime.now(UTC) if payload.status == "completed" else None
        changes.append(f"status:{old_status}->{payload.status}")

    if changes:
        event_type = (
            "project.milestone_completed"
            if payload.status == "completed" and old_status != "completed"
            else "project.milestone_updated"
        )
        summary = (
            f"Completed milestone '{ms.title}'"
            if event_type == "project.milestone_completed"
            else f"Updated milestone '{ms.title}' ({', '.join(changes)})"
        )
        session.add(
            ProjectActivity(
                organization_id=tenant.organization_id,
                project_id=project.id,
                actor_user_id=tenant.user_id,
                event_type=event_type,
                summary=summary,
                metadata_json={"milestone_id": str(ms.id), "changes": changes},
            )
        )
        if (
            event_type == "project.milestone_completed"
            and project.owner_user_id
            and project.owner_user_id != tenant.user_id
        ):
            await create_notification_if_absent(
                session,
                organization_id=tenant.organization_id,
                recipient_user_id=project.owner_user_id,
                category="project",
                title=f"Milestone completed: {ms.title}",
                body=f"Project: {project.code} — {project.name}",
                action_url=f"/app/projects/{project.id}",
                required_permission="projects.read",
            )
        await record_audit_event(
            session,
            action="project.milestone.update",
            entity_type="project_milestone",
            entity_id=str(ms.id),
            organization_id=tenant.organization_id,
            actor_user_id=tenant.user_id,
            ip_address=ip_address,
            metadata={"changes": changes},
        )
        if event_type == "project.milestone_completed":
            await dispatch_workflow_event(
                session,
                organization_id=tenant.organization_id,
                event_type="milestone.completed",
                event_id=f"milestone.completed:{ms.id}",
                payload={
                    "milestone_id": str(ms.id),
                    "title": ms.title,
                    "project_id": str(project.id),
                    "project_name": project.name,
                    "owner_user_id": str(ms.owner_user_id or project.owner_user_id or ""),
                },
                tenant=tenant,
            )
        await session.commit()

    loaded = (
        await session.execute(
            select(ProjectMilestone)
            .where(ProjectMilestone.id == ms.id)
            .options(selectinload(ProjectMilestone.owner))
        )
    ).scalar_one()
    ms_tasks = (
        await session.execute(
            select(Task.status).where(
                Task.organization_id == tenant.organization_id,
                Task.milestone_id == ms.id,
                Task.status != "cancelled",
            )
        )
    ).scalars().all()
    stats = (len(ms_tasks), sum(1 for st in ms_tasks if st == "completed"))
    return _to_milestone_read(
        loaded,
        today=org_today(tenant.organization_timezone),
        task_stats=stats,
    )


async def delete_milestone(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    project_id: uuid.UUID,
    milestone_id: uuid.UUID,
    ip_address: str,
) -> None:
    project = await _require_project_access(
        session, tenant=tenant, project_id=project_id, require_write=True
    )
    if project.status in _CLOSED_PROJECT_STATUSES:
        raise ConflictError(
            f"Project '{project.code}' is {project.status}. Reopen it before deleting milestones."
        )
    ms = (
        await session.execute(
            select(ProjectMilestone).where(
                ProjectMilestone.id == milestone_id,
                ProjectMilestone.project_id == project_id,
                ProjectMilestone.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if ms is None:
        raise NotFoundError("Milestone was not found.")

    title = ms.title
    await session.execute(
        update(Task)
        .where(
            Task.organization_id == tenant.organization_id,
            Task.milestone_id == ms.id,
        )
        .values(milestone_id=None)
    )
    await session.delete(ms)
    session.add(
        ProjectActivity(
            organization_id=tenant.organization_id,
            project_id=project.id,
            actor_user_id=tenant.user_id,
            event_type="project.milestone_deleted",
            summary=f"Deleted milestone '{title}'",
        )
    )
    await record_audit_event(
        session,
        action="project.milestone.delete",
        entity_type="project_milestone",
        entity_id=str(milestone_id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"title": title},
    )
    await session.commit()


async def create_project_task(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    project_id: uuid.UUID,
    payload: ProjectTaskCreate,
    ip_address: str,
    commit: bool = True,
) -> TaskRead:
    project = await _require_project_access(
        session, tenant=tenant, project_id=project_id, require_write=True
    )
    task = await create_task_internal(
        session,
        tenant=tenant,
        payload=TaskCreate(
            title=payload.title,
            description=payload.description,
            status=payload.status,
            priority=payload.priority,
            start_date=payload.start_date,
            due_at=payload.due_at,
            estimated_hours=payload.estimated_hours,
            assignee_user_id=payload.assignee_user_id,
            project_id=project.id,
            milestone_id=payload.milestone_id,
            label_ids=payload.label_ids,
            source_module="projects",
            source_entity_type="project",
            source_entity_id=project.id,
        ),
        ip_address=ip_address,
    )
    if commit:
        await session.commit()
    else:
        await session.flush()

    loaded = (
        await session.execute(
            select(Task)
            .where(Task.id == task.id)
            .options(
                selectinload(Task.assignee),
                selectinload(Task.creator),
                selectinload(Task.project),
                selectinload(Task.milestone),
                selectinload(Task.parent_task),
                selectinload(Task.label_links).selectinload(TaskLabelLink.label),
            )
        )
    ).scalar_one()
    return _to_task_read(loaded, include_project_meta=True)


async def add_project_comment(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    project_id: uuid.UUID,
    payload: ProjectCommentCreate,
    ip_address: str = "",
) -> ProjectCommentRead:
    project = await _require_project_access(
        session, tenant=tenant, project_id=project_id
    )
    comment = ProjectComment(
        organization_id=tenant.organization_id,
        project_id=project.id,
        author_user_id=tenant.user_id,
        body=payload.body.strip(),
    )
    session.add(comment)
    await session.flush()
    await record_audit_event(
        session,
        action="project.comment.create",
        entity_type="project",
        entity_id=str(project.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"comment_id": str(comment.id)},
    )

    recipients: set[uuid.UUID] = set()
    if project.owner_user_id and project.owner_user_id != tenant.user_id:
        recipients.add(project.owner_user_id)
    for m in project.members:
        if m.project_role == "lead" and m.user_id != tenant.user_id:
            recipients.add(m.user_id)
    for uid in recipients:
        await create_notification_if_absent(
            session,
            organization_id=tenant.organization_id,
            recipient_user_id=uid,
            category="project",
            title=f"New comment on project: {project.name}",
            body=comment.body[:120],
            action_url=f"/app/projects/{project.id}",
            required_permission="projects.read",
        )

    await session.commit()
    loaded = (
        await session.execute(
            select(ProjectComment)
            .where(ProjectComment.id == comment.id)
            .options(selectinload(ProjectComment.author))
        )
    ).scalar_one()
    return ProjectCommentRead(
        id=loaded.id,
        project_id=loaded.project_id,
        author_user_id=loaded.author_user_id,
        author_name=loaded.author.full_name if loaded.author else "System",
        body=loaded.body,
        created_at=loaded.created_at,
        updated_at=loaded.updated_at,
        is_edited=False,
    )


async def update_project_comment(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    project_id: uuid.UUID,
    comment_id: uuid.UUID,
    payload: ProjectCommentUpdate,
    ip_address: str = "",
) -> ProjectCommentRead:
    await _require_project_access(session, tenant=tenant, project_id=project_id)
    comment = (
        await session.execute(
            select(ProjectComment)
            .where(
                ProjectComment.id == comment_id,
                ProjectComment.project_id == project_id,
                ProjectComment.organization_id == tenant.organization_id,
            )
            .options(selectinload(ProjectComment.author))
        )
    ).scalar_one_or_none()
    if comment is None:
        raise NotFoundError("Comment was not found.")
    if comment.author_user_id != tenant.user_id:
        raise AuthorizationError("You can only edit your own comments.")
    cleaned = payload.body.strip()
    if cleaned != comment.body:
        comment.body = cleaned
        comment.updated_at = datetime.now(UTC)
        await record_audit_event(
            session,
            action="project.comment.update",
            entity_type="project",
            entity_id=str(project_id),
            organization_id=tenant.organization_id,
            actor_user_id=tenant.user_id,
            ip_address=ip_address,
            metadata={"comment_id": str(comment.id)},
        )
        await session.commit()
        await session.refresh(comment)
    return ProjectCommentRead(
        id=comment.id,
        project_id=comment.project_id,
        author_user_id=comment.author_user_id,
        author_name=comment.author.full_name if comment.author else "System",
        body=comment.body,
        created_at=comment.created_at,
        updated_at=comment.updated_at,
        is_edited=(
            comment.updated_at is not None
            and (comment.updated_at - comment.created_at).total_seconds() > 1
        ),
    )


async def delete_project_comment(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    project_id: uuid.UUID,
    comment_id: uuid.UUID,
    ip_address: str = "",
) -> None:
    await _require_project_access(session, tenant=tenant, project_id=project_id)
    comment = (
        await session.execute(
            select(ProjectComment).where(
                ProjectComment.id == comment_id,
                ProjectComment.project_id == project_id,
                ProjectComment.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if comment is None:
        raise NotFoundError("Comment was not found.")
    if (
        comment.author_user_id != tenant.user_id
        and "projects.manage" not in tenant.permissions
        and "projects.delete" not in tenant.permissions
    ):
        raise AuthorizationError("You can only delete your own comments.")
    await record_audit_event(
        session,
        action="project.comment.delete",
        entity_type="project",
        entity_id=str(project_id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"comment_id": str(comment.id)},
    )
    await session.delete(comment)
    await session.commit()


async def sync_project_deadline_notifications(
    session: AsyncSession, *, tenant: TenantContext
) -> TaskNotificationSyncResponse:
    """Emit idempotent upcoming and overdue milestone notifications."""
    today = org_today(tenant.organization_timezone)
    soon_cutoff = today + timedelta(days=3)

    filters: list[ColumnElement[bool]] = [
        Project.organization_id == tenant.organization_id,
        Project.status.not_in(list(_CLOSED_PROJECT_STATUSES)),
    ]
    vis_clause = accessible_project_clause(tenant)
    if vis_clause is not None:
        filters.append(vis_clause)

    projects = (await session.execute(select(Project).where(*filters))).scalars().all()
    if not projects:
        return TaskNotificationSyncResponse(notifications_created=0)
    proj_map = {p.id: p for p in projects}

    milestones = (
        await session.execute(
            select(ProjectMilestone).where(
                ProjectMilestone.organization_id == tenant.organization_id,
                ProjectMilestone.project_id.in_(list(proj_map.keys())),
                ProjectMilestone.status == "open",
                ProjectMilestone.due_date.is_not(None),
                ProjectMilestone.due_date <= soon_cutoff,
            )
        )
    ).scalars().all()

    created = 0
    for ms in milestones:
        proj = proj_map.get(ms.project_id)
        if proj is None or ms.due_date is None:
            continue
        recipient_id = ms.owner_user_id or proj.owner_user_id
        if recipient_id is None:
            continue
        is_over = ms.due_date < today
        notif = await create_notification_if_absent(
            session,
            organization_id=tenant.organization_id,
            recipient_user_id=recipient_id,
            category="project",
            title=(
                f"Overdue milestone: {ms.title} ({proj.code})"
                if is_over
                else f"Milestone due soon: {ms.title} ({proj.code})"
            ),
            body=f"Project: {proj.name} · Due {ms.due_date.isoformat()}",
            action_url=f"/app/projects/{proj.id}",
            required_permission="projects.read",
            dedup_key=(
                f"milestone-overdue:{ms.id}:{today.isoformat()}"
                if is_over
                else f"milestone-due-soon:{ms.id}:{today.isoformat()}"
            ),
        )
        if notif is not None:
            created += 1

    delayed_projects = [
        p
        for p in projects
        if p.target_end_date is not None and p.target_end_date < today
    ]
    for dp in delayed_projects:
        await dispatch_workflow_event(
            session,
            organization_id=tenant.organization_id,
            event_type="project.delayed",
            event_id=f"project.delayed:{dp.id}:{today.isoformat()}",
            payload={
                "project_id": str(dp.id),
                "code": dp.code,
                "name": dp.name,
                "target_end_date": dp.target_end_date.isoformat() if dp.target_end_date else "",
                "owner_user_id": str(dp.owner_user_id) if dp.owner_user_id else None,
            },
            tenant=tenant,
        )

    if created > 0 or delayed_projects:
        await session.commit()
    return TaskNotificationSyncResponse(notifications_created=created)
