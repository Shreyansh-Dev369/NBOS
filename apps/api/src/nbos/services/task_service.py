"""Shared Task Management service used across general operations, CRM, and Projects."""

from __future__ import annotations

import uuid
from collections import deque
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import ColumnElement, asc, case, desc, func, inspect, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.core.errors import (
    AuthorizationError,
    ConflictError,
    ModuleDisabledError,
    NotFoundError,
    ValidationError,
)
from nbos.db.models import (
    CRMCompany,
    CRMContact,
    CRMDeal,
    CRMLead,
    ERPSaleRecord,
    FinanceInvoice,
    Membership,
    Project,
    ProjectActivity,
    ProjectMember,
    ProjectMilestone,
    Task,
    TaskActivity,
    TaskComment,
    TaskDependency,
    TaskLabel,
    TaskLabelLink,
)
from nbos.db.repository import TenantContext
from nbos.schemas.tasks import (
    TaskActivityRead,
    TaskBlockingSummary,
    TaskBlocksSummary,
    TaskCommentCreate,
    TaskCommentRead,
    TaskCommentUpdate,
    TaskCreate,
    TaskDependencyCreate,
    TaskDetailRead,
    TaskLabelCreate,
    TaskLabelRead,
    TaskListResponse,
    TaskRead,
    TaskSummaryCounts,
    TaskUpdate,
)
from nbos.services._helpers import as_utc, escape_like, org_today, safe_zoneinfo
from nbos.services.audit_service import record_audit_event
from nbos.services.notification_service import create_notification_if_absent
from nbos.services.workflow_service import dispatch_workflow_event

_VALID_STATUSES = frozenset(
    {"todo", "in_progress", "in_review", "blocked", "completed", "cancelled"}
)
_CLOSED_PROJECT_STATUSES = frozenset({"completed", "cancelled", "archived"})
_VALID_TASK_TRANSITIONS: dict[str, frozenset[str]] = {
    "todo": frozenset({"in_progress", "in_review", "blocked", "completed", "cancelled"}),
    "in_progress": frozenset({"todo", "in_review", "blocked", "completed", "cancelled"}),
    "in_review": frozenset({"todo", "in_progress", "blocked", "completed", "cancelled"}),
    "blocked": frozenset({"todo", "in_progress", "cancelled"}),
    "completed": frozenset({"todo", "in_progress", "in_review"}),
    "cancelled": frozenset({"todo", "in_progress"}),
}


def _is_overdue(task: Task, now: datetime) -> bool:
    due = as_utc(task.due_at)
    return (
        due is not None
        and due < now
        and task.status not in {"completed", "cancelled"}
    )


def _is_due_soon(task: Task, now: datetime) -> bool:
    due = as_utc(task.due_at)
    if due is None or task.status in {"completed", "cancelled"}:
        return False
    return now <= due <= now + timedelta(hours=48)


def _next_due(current_due: datetime | None, rule: str) -> datetime:
    base = as_utc(current_due) or datetime.now(UTC)
    if rule == "daily":
        return base + timedelta(days=1)
    if rule == "weekly":
        return base + timedelta(days=7)
    next_month = base.month + 1
    next_year = base.year + (1 if next_month > 12 else 0)
    month_num = 1 if next_month > 12 else next_month
    return base.replace(year=next_year, month=month_num, day=min(base.day, 28))


def accessible_task_clause(tenant: TenantContext) -> ColumnElement[bool] | None:
    """Return SQLAlchemy filter restricting project-linked tasks by project membership."""
    if "projects.manage" in tenant.permissions:
        return None
    accessible_project_ids = select(Project.id).where(
        Project.organization_id == tenant.organization_id,
        or_(
            Project.owner_user_id == tenant.user_id,
            Project.id.in_(
                select(ProjectMember.project_id).where(
                    ProjectMember.organization_id == tenant.organization_id,
                    ProjectMember.user_id == tenant.user_id,
                )
            ),
        ),
    )
    return or_(
        Task.project_id.is_(None),
        Task.assignee_user_id == tenant.user_id,
        Task.created_by_user_id == tenant.user_id,
        Task.project_id.in_(accessible_project_ids),
    )


async def _ensure_org_member(
    session: AsyncSession, *, organization_id: uuid.UUID, user_id: uuid.UUID
) -> Membership:
    from nbos.services._helpers import ensure_active_org_member

    return await ensure_active_org_member(
        session, organization_id=organization_id, user_id=user_id
    )


async def _validate_project_link(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    project_id: uuid.UUID,
    milestone_id: uuid.UUID | None,
    require_write: bool = True,
) -> tuple[Project, ProjectMilestone | None]:
    if "projects" not in tenant.enabled_modules:
        raise ModuleDisabledError("projects")
    project = (
        await session.execute(
            select(Project)
            .where(
                Project.id == project_id,
                Project.organization_id == tenant.organization_id,
            )
            .options(selectinload(Project.members))
        )
    ).scalar_one_or_none()
    if project is None:
        raise ValidationError("Selected project does not belong to this organization.")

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
    if require_write and project.status in _CLOSED_PROJECT_STATUSES:
        raise ConflictError(
            f"Project '{project.code}' is {project.status}. "
            "Reopen it before adding or editing tasks."
        )

    milestone: ProjectMilestone | None = None
    if milestone_id is not None:
        milestone = (
            await session.execute(
                select(ProjectMilestone).where(
                    ProjectMilestone.id == milestone_id,
                    ProjectMilestone.project_id == project.id,
                    ProjectMilestone.organization_id == tenant.organization_id,
                )
            )
        ).scalar_one_or_none()
        if milestone is None:
            raise ValidationError("Milestone does not belong to the selected project.")
    return project, milestone


async def _load_tenant_labels(
    session: AsyncSession, *, organization_id: uuid.UUID, label_ids: list[uuid.UUID]
) -> list[TaskLabel]:
    if not label_ids:
        return []
    unique_ids = list(dict.fromkeys(label_ids))
    labels = (
        await session.execute(
            select(TaskLabel).where(
                TaskLabel.organization_id == organization_id,
                TaskLabel.id.in_(unique_ids),
            )
        )
    ).scalars().all()
    if len(labels) != len(unique_ids):
        raise ValidationError("One or more task labels do not belong to this organization.")
    return list(labels)


async def batch_task_extras(
    session: AsyncSession,
    *,
    organization_id: uuid.UUID,
    task_ids: list[uuid.UUID],
) -> tuple[dict[uuid.UUID, tuple[int, int]], set[uuid.UUID]]:
    """Batch-load subtask counts and open blocker indicators without N+1 queries."""
    if not task_ids:
        return {}, set()
    sub_rows = (
        await session.execute(
            select(Task.parent_task_id, Task.status).where(
                Task.organization_id == organization_id,
                Task.parent_task_id.in_(task_ids),
                Task.status != "cancelled",
            )
        )
    ).all()
    sub_stats: dict[uuid.UUID, tuple[int, int]] = {}
    for parent_id, st in sub_rows:
        if parent_id is None:
            continue
        tot, done = sub_stats.get(parent_id, (0, 0))
        sub_stats[parent_id] = (tot + 1, done + (1 if st == "completed" else 0))

    blocker_rows = (
        await session.execute(
            select(TaskDependency.task_id)
            .join(Task, Task.id == TaskDependency.depends_on_task_id)
            .where(
                TaskDependency.organization_id == organization_id,
                TaskDependency.task_id.in_(task_ids),
                Task.status.notin_(("completed", "cancelled")),
            )
            .distinct()
        )
    ).scalars().all()
    return sub_stats, set(blocker_rows)


def _to_task_read(
    task: Task,
    *,
    subtask_stats: dict[uuid.UUID, tuple[int, int]] | None = None,
    blocked_task_ids: set[uuid.UUID] | None = None,
    include_project_meta: bool = True,
) -> TaskRead:
    now = datetime.now(UTC)
    unloaded = inspect(task).unloaded
    assignee = None if "assignee" in unloaded else task.assignee
    creator = None if "creator" in unloaded else task.creator
    project = None if "project" in unloaded else task.project
    milestone = None if "milestone" in unloaded else task.milestone
    parent_task = None if "parent_task" in unloaded else task.parent_task
    label_links = [] if "label_links" in unloaded else task.label_links

    labels = [
        TaskLabelRead(
            id=link.label.id,
            organization_id=link.label.organization_id,
            name=link.label.name,
            color=link.label.color,
            created_at=link.label.created_at,
        )
        for link in label_links
        if link.label is not None
    ]
    sub_tot, sub_done = (subtask_stats or {}).get(task.id, (0, 0))
    return TaskRead(
        id=task.id,
        organization_id=task.organization_id,
        title=task.title,
        description=task.description,
        status=task.status,
        priority=task.priority,
        start_date=task.start_date,
        due_at=task.due_at,
        completed_at=task.completed_at,
        estimated_hours=task.estimated_hours,
        assignee_user_id=task.assignee_user_id,
        assignee_name=assignee.full_name if assignee else None,
        created_by_user_id=task.created_by_user_id,
        creator_name=creator.full_name if creator else None,
        source_module=task.source_module,
        source_entity_type=task.source_entity_type,
        source_entity_id=task.source_entity_id,
        project_id=task.project_id if include_project_meta else None,
        project_code=(project.code if project else None) if include_project_meta else None,
        project_name=(project.name if project else None) if include_project_meta else None,
        milestone_id=task.milestone_id if include_project_meta else None,
        milestone_title=(
            (milestone.title if milestone else None) if include_project_meta else None
        ),
        parent_task_id=task.parent_task_id,
        parent_task_title=parent_task.title if parent_task else None,
        subtask_count=sub_tot,
        completed_subtask_count=sub_done,
        is_blocked_by_dependencies=(
            task.id in blocked_task_ids if blocked_task_ids is not None else False
        ),
        is_due_soon=_is_due_soon(task, now),
        recurrence_rule=task.recurrence_rule,
        is_overdue=_is_overdue(task, now),
        labels=labels,
        created_at=task.created_at,
        updated_at=task.updated_at,
    )


def _task_load_options() -> tuple[object, ...]:
    return (
        selectinload(Task.assignee),
        selectinload(Task.creator),
        selectinload(Task.project),
        selectinload(Task.milestone),
        selectinload(Task.parent_task),
        selectinload(Task.label_links).selectinload(TaskLabelLink.label),
    )


async def _load_task_with_relations(
    session: AsyncSession, *, organization_id: uuid.UUID, task_id: uuid.UUID
) -> Task | None:
    stmt = (
        select(Task)
        .where(Task.id == task_id, Task.organization_id == organization_id)
        .options(*_task_load_options())  # type: ignore[arg-type]
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def _require_task_access(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    task_id: uuid.UUID,
    require_write: bool = False,
    detailed: bool = False,
) -> Task:
    opts = list(_task_load_options())
    if detailed:
        opts.extend(
            [
                selectinload(Task.comments).selectinload(TaskComment.author),
                selectinload(Task.activities).selectinload(TaskActivity.actor),
                selectinload(Task.subtasks).selectinload(Task.assignee),
                selectinload(Task.subtasks).selectinload(Task.creator),
                selectinload(Task.subtasks)
                .selectinload(Task.label_links)
                .selectinload(TaskLabelLink.label),
            ]
        )
    stmt = (
        select(Task)
        .where(Task.id == task_id, Task.organization_id == tenant.organization_id)
        .options(*opts)  # type: ignore[arg-type]
    )
    task = (await session.execute(stmt)).scalar_one_or_none()
    if task is None:
        raise NotFoundError("Task was not found.")

    if task.project_id is not None:
        project = (
            await session.execute(
                select(Project)
                .where(
                    Project.id == task.project_id,
                    Project.organization_id == tenant.organization_id,
                )
                .options(selectinload(Project.members))
            )
        ).scalar_one_or_none()
        if project is not None:
            is_manager = "projects.manage" in tenant.permissions
            is_owner = project.owner_user_id == tenant.user_id
            membership = next(
                (m for m in project.members if m.user_id == tenant.user_id), None
            )
            is_task_actor = (
                task.assignee_user_id == tenant.user_id
                or task.created_by_user_id == tenant.user_id
            )
            if not (is_manager or is_owner or membership is not None or is_task_actor):
                raise AuthorizationError(
                    "You do not have access to tasks inside this project."
                )
            if (
                require_write
                and not (is_manager or is_owner)
                and membership is not None
                and membership.project_role == "viewer"
            ):
                raise AuthorizationError("Project viewers do not have edit permissions.")
            if require_write and project.status in _CLOSED_PROJECT_STATUSES:
                raise ConflictError(
                    f"Project '{project.code}' is {project.status}. "
                    "Reopen the project before modifying its tasks."
                )
    return task


def _validate_task_dates(
    start_date: date | None, due_at: datetime | None, org_timezone: str
) -> None:
    if start_date is None or due_at is None:
        return
    due_local_date = as_utc(due_at)
    if due_local_date is None:
        return
    if due_local_date.astimezone(safe_zoneinfo(org_timezone)).date() < start_date:
        raise ValidationError("Task due date cannot precede start date.")


async def create_task_internal(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: TaskCreate,
    ip_address: str,
) -> Task:
    """Create a task within an open transaction (reused by Tasks, CRM, and Projects)."""
    if payload.status not in _VALID_STATUSES:
        raise ValidationError(f"Unsupported task status '{payload.status}'.")

    if payload.assignee_user_id is not None:
        await _ensure_org_member(
            session,
            organization_id=tenant.organization_id,
            user_id=payload.assignee_user_id,
        )

    project_id = payload.project_id
    milestone_id = payload.milestone_id
    parent_task: Task | None = None
    if payload.parent_task_id is not None:
        parent_task = await _require_task_access(
            session,
            tenant=tenant,
            task_id=payload.parent_task_id,
            require_write=True,
        )
        if parent_task.parent_task_id is not None:
            raise ValidationError("Subtasks cannot be nested more than one level deep.")
        if project_id is None and parent_task.project_id is not None:
            project_id = parent_task.project_id
        elif (
            project_id is not None
            and parent_task.project_id is not None
            and project_id != parent_task.project_id
        ):
            raise ValidationError(
                "Subtask must belong to the same project as its parent task."
            )

    if milestone_id is not None and project_id is None:
        raise ValidationError("A milestone can only be linked when a project is selected.")

    source_module = payload.source_module
    source_entity_type = payload.source_entity_type
    source_entity_id = payload.source_entity_id

    if project_id is not None:
        project, _ = await _validate_project_link(
            session,
            tenant=tenant,
            project_id=project_id,
            milestone_id=milestone_id,
            require_write=True,
        )
        if source_module == "tasks" and not source_entity_id:
            source_module = "projects"
            source_entity_type = "project"
            source_entity_id = project.id
    elif source_entity_id is not None and source_entity_type:
        norm_type = source_entity_type.strip().lower()
        entity_model_map: dict[str, Any] = {
            "lead": CRMLead,
            "crm_lead": CRMLead,
            "deal": CRMDeal,
            "crm_deal": CRMDeal,
            "contact": CRMContact,
            "crm_contact": CRMContact,
            "company": CRMCompany,
            "crm_company": CRMCompany,
            "project": Project,
            "erp_sale": ERPSaleRecord,
            "finance_invoice": FinanceInvoice,
        }
        target_model = entity_model_map.get(norm_type)
        if target_model is not None:
            owned = (
                await session.execute(
                    select(target_model.id).where(
                        target_model.id == source_entity_id,
                        target_model.organization_id == tenant.organization_id,
                    )
                )
            ).scalar_one_or_none()
            if owned is None:
                raise ValidationError(
                    "Referenced source entity does not belong to this organization."
                )

    _validate_task_dates(payload.start_date, payload.due_at, tenant.organization_timezone)

    labels = await _load_tenant_labels(
        session,
        organization_id=tenant.organization_id,
        label_ids=payload.label_ids,
    )

    completed_at = datetime.now(UTC) if payload.status == "completed" else None
    task = Task(
        organization_id=tenant.organization_id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        status=payload.status,
        priority=payload.priority,
        start_date=payload.start_date,
        due_at=payload.due_at,
        completed_at=completed_at,
        estimated_hours=payload.estimated_hours,
        assignee_user_id=payload.assignee_user_id,
        created_by_user_id=tenant.user_id,
        source_module=source_module,
        source_entity_type=source_entity_type,
        source_entity_id=source_entity_id,
        project_id=project_id,
        milestone_id=milestone_id,
        parent_task_id=parent_task.id if parent_task else None,
        recurrence_rule=payload.recurrence_rule,
    )
    session.add(task)
    await session.flush()

    for label in labels:
        session.add(TaskLabelLink(task_id=task.id, label_id=label.id))

    session.add(
        TaskActivity(
            organization_id=tenant.organization_id,
            task_id=task.id,
            actor_user_id=tenant.user_id,
            event_type="task.created",
            summary=f"Created task '{task.title}'",
            metadata_json={"status": task.status, "priority": task.priority},
        )
    )
    if parent_task is not None:
        session.add(
            TaskActivity(
                organization_id=tenant.organization_id,
                task_id=parent_task.id,
                actor_user_id=tenant.user_id,
                event_type="task.subtask_added",
                summary=f"Added subtask '{task.title}'",
                metadata_json={"subtask_id": str(task.id)},
            )
        )
    if project_id is not None:
        session.add(
            ProjectActivity(
                organization_id=tenant.organization_id,
                project_id=project_id,
                actor_user_id=tenant.user_id,
                event_type="project.task_created",
                summary=f"Created task '{task.title}'",
                metadata_json={"task_id": str(task.id)},
            )
        )

    if task.assignee_user_id and task.assignee_user_id != tenant.user_id:
        await create_notification_if_absent(
            session,
            organization_id=tenant.organization_id,
            recipient_user_id=task.assignee_user_id,
            category="task",
            title=f"Assigned task: {task.title}",
            body=f"Priority: {task.priority}.",
            action_url=f"/app/tasks/{task.id}",
            required_permission="tasks.read",
            dedup_key=f"task-assigned:{task.id}:{task.assignee_user_id}",
        )

    await record_audit_event(
        session,
        action="task.create",
        entity_type="task",
        entity_id=str(task.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={
            "source_module": task.source_module,
            "priority": task.priority,
            "project_id": str(project_id) if project_id else None,
            "assignee_user_id": str(task.assignee_user_id) if task.assignee_user_id else None,
        },
    )
    if task.assignee_user_id is not None:
        await dispatch_workflow_event(
            session,
            organization_id=tenant.organization_id,
            event_type="task.assigned",
            event_id=f"task.assigned:{task.id}:{task.assignee_user_id}",
            payload={
                "task_id": str(task.id),
                "title": task.title,
                "priority": task.priority,
                "assignee_user_id": str(task.assignee_user_id),
            },
            tenant=tenant,
        )
    return task


async def create_task(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: TaskCreate,
    ip_address: str,
    commit: bool = True,
) -> TaskRead:
    task = await create_task_internal(
        session, tenant=tenant, payload=payload, ip_address=ip_address
    )
    if commit:
        await session.commit()
    else:
        await session.flush()
    loaded = await _load_task_with_relations(
        session, organization_id=tenant.organization_id, task_id=task.id
    )
    if loaded is None:
        raise NotFoundError("Created task could not be reloaded.")
    include_proj = "projects" in tenant.enabled_modules and "projects.read" in tenant.permissions
    return _to_task_read(loaded, include_project_meta=include_proj)


async def list_tasks(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    view: str = "all",
    status: str | None = None,
    priority: str | None = None,
    assignee_id: uuid.UUID | None = None,
    creator_id: uuid.UUID | None = None,
    project_id: uuid.UUID | None = None,
    milestone_id: uuid.UUID | None = None,
    source_module: str | None = None,
    source_entity_id: uuid.UUID | None = None,
    label_id: uuid.UUID | None = None,
    due_from: date | None = None,
    due_to: date | None = None,
    search: str | None = None,
    sort_by: str = "created_at",
    sort_dir: str = "desc",
    limit: int = 50,
    offset: int = 0,
) -> TaskListResponse:
    if due_from is not None and due_to is not None and due_to < due_from:
        raise ValidationError("due_to must be on or after due_from.")

    now = datetime.now(UTC)
    today = org_today(tenant.organization_timezone, now_utc=now)
    upcoming_end = now + timedelta(days=7)

    base_filters: list[ColumnElement[bool]] = [
        Task.organization_id == tenant.organization_id
    ]
    access_clause = accessible_task_clause(tenant)
    if access_clause is not None:
        base_filters.append(access_clause)

    stmt = select(Task).where(*base_filters).options(*_task_load_options())  # type: ignore[arg-type]
    count_stmt = select(func.count(Task.id)).where(*base_filters)

    filters: list[ColumnElement[bool]] = []
    if view in {"my", "assigned"}:
        filters.append(Task.assignee_user_id == tenant.user_id)
    elif view == "created_by_me":
        filters.append(Task.created_by_user_id == tenant.user_id)
    elif view == "team":
        filters.append(Task.assignee_user_id.is_not(None))
    elif view == "upcoming":
        filters.append(Task.due_at.is_not(None))
        filters.append(Task.due_at >= now)
        filters.append(Task.due_at <= upcoming_end)
        filters.append(Task.status.not_in(["completed", "cancelled"]))
    elif view == "overdue":
        filters.append(Task.due_at.is_not(None))
        filters.append(Task.due_at < now)
        filters.append(Task.status.not_in(["completed", "cancelled"]))
    elif view == "completed":
        filters.append(Task.status == "completed")
    elif view == "attention":
        filters.append(Task.status.not_in(["completed", "cancelled"]))
        filters.append(
            or_(
                Task.status == "blocked",
                Task.priority == "urgent",
                Task.due_at <= now + timedelta(hours=48),
            )
        )

    if status:
        filters.append(Task.status == status)
    if priority:
        filters.append(Task.priority == priority)
    if assignee_id:
        filters.append(Task.assignee_user_id == assignee_id)
    if creator_id:
        filters.append(Task.created_by_user_id == creator_id)
    if project_id:
        filters.append(Task.project_id == project_id)
    if milestone_id:
        filters.append(Task.milestone_id == milestone_id)
    if source_module:
        filters.append(Task.source_module == source_module)
    if source_entity_id:
        filters.append(Task.source_entity_id == source_entity_id)
    if label_id:
        sub = select(TaskLabelLink.task_id).where(TaskLabelLink.label_id == label_id)
        filters.append(Task.id.in_(sub))
    if due_from is not None:
        tz = safe_zoneinfo(tenant.organization_timezone)
        start_dt = datetime(
            due_from.year, due_from.month, due_from.day, 0, 0, 0, tzinfo=tz
        ).astimezone(UTC)
        filters.append(Task.due_at.is_not(None))
        filters.append(Task.due_at >= start_dt)
    if due_to is not None:
        tz = safe_zoneinfo(tenant.organization_timezone)
        end_dt = datetime(
            due_to.year, due_to.month, due_to.day, 23, 59, 59, 999999, tzinfo=tz
        ).astimezone(UTC)
        filters.append(Task.due_at.is_not(None))
        filters.append(Task.due_at <= end_dt)
    if search and search.strip():
        pattern = f"%{escape_like(search.strip())}%"
        filters.append(
            or_(
                Task.title.ilike(pattern, escape="\\"),
                Task.description.ilike(pattern, escape="\\"),
            )
        )

    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    priority_rank = case(
        (Task.priority == "urgent", 4),
        (Task.priority == "high", 3),
        (Task.priority == "medium", 2),
        else_=1,
    )
    sort_columns = {
        "due_at": Task.due_at,
        "priority": priority_rank,
        "created_at": Task.created_at,
        "updated_at": Task.updated_at,
        "status": Task.status,
    }
    sort_col = sort_columns.get(sort_by, Task.created_at)
    order_expr = asc(sort_col) if sort_dir == "asc" else desc(sort_col)

    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (
        await session.execute(stmt.order_by(order_expr).limit(limit).offset(offset))
    ).scalars().all()

    task_ids = [t.id for t in rows]
    sub_stats, blocked_ids = await batch_task_extras(
        session, organization_id=tenant.organization_id, task_ids=task_ids
    )

    # Tenant-scoped authorized summary across visible tasks
    all_rows = (
        await session.execute(select(Task.status, Task.due_at).where(*base_filters))
    ).all()
    tz = safe_zoneinfo(tenant.organization_timezone)
    due_today_count = 0
    upcoming_count = 0
    overdue_count = 0
    for r_status, r_due in all_rows:
        if r_status in {"completed", "cancelled"} or r_due is None:
            continue
        due_utc = as_utc(r_due)
        if due_utc is None:
            continue
        if due_utc < now:
            overdue_count += 1
        elif due_utc <= upcoming_end:
            upcoming_count += 1
        if due_utc.astimezone(tz).date() == today:
            due_today_count += 1

    summary = TaskSummaryCounts(
        total=len(all_rows),
        todo=sum(1 for r in all_rows if r.status == "todo"),
        in_progress=sum(1 for r in all_rows if r.status == "in_progress"),
        in_review=sum(1 for r in all_rows if r.status == "in_review"),
        blocked=sum(1 for r in all_rows if r.status == "blocked"),
        completed=sum(1 for r in all_rows if r.status == "completed"),
        cancelled=sum(1 for r in all_rows if r.status == "cancelled"),
        overdue=overdue_count,
        due_today=due_today_count,
        upcoming=upcoming_count,
    )

    include_proj = "projects" in tenant.enabled_modules and "projects.read" in tenant.permissions
    return TaskListResponse(
        items=[
            _to_task_read(
                t,
                subtask_stats=sub_stats,
                blocked_task_ids=blocked_ids,
                include_project_meta=include_proj,
            )
            for t in rows
        ],
        total=total,
        limit=limit,
        offset=offset,
        summary=summary,
    )


async def get_task_detail(
    session: AsyncSession, *, tenant: TenantContext, task_id: uuid.UUID
) -> TaskDetailRead:
    task = await _require_task_access(
        session, tenant=tenant, task_id=task_id, require_write=False, detailed=True
    )

    blocked_by_rows = (
        await session.execute(
            select(TaskDependency)
            .where(
                TaskDependency.organization_id == tenant.organization_id,
                TaskDependency.task_id == task.id,
            )
            .options(selectinload(TaskDependency.blocking_task))
        )
    ).scalars().all()

    blocks_rows = (
        await session.execute(
            select(TaskDependency, Task)
            .join(Task, Task.id == TaskDependency.task_id)
            .where(
                TaskDependency.organization_id == tenant.organization_id,
                TaskDependency.depends_on_task_id == task.id,
            )
        )
    ).all()

    all_ids = [task.id, *[st.id for st in task.subtasks]]
    sub_stats, blocked_ids = await batch_task_extras(
        session, organization_id=tenant.organization_id, task_ids=all_ids
    )
    include_proj = "projects" in tenant.enabled_modules and "projects.read" in tenant.permissions
    base = _to_task_read(
        task,
        subtask_stats=sub_stats,
        blocked_task_ids=blocked_ids,
        include_project_meta=include_proj,
    )
    return TaskDetailRead(
        **base.model_dump(),
        comments=[
            TaskCommentRead(
                id=c.id,
                task_id=c.task_id,
                author_user_id=c.author_user_id,
                author_name=c.author.full_name if c.author else "System",
                body=c.body,
                created_at=c.created_at,
                updated_at=c.updated_at,
                is_edited=(
                    c.updated_at is not None
                    and c.created_at is not None
                    and (c.updated_at - c.created_at).total_seconds() > 1
                ),
            )
            for c in task.comments
        ],
        activities=[
            TaskActivityRead(
                id=a.id,
                task_id=a.task_id,
                actor_user_id=a.actor_user_id,
                actor_name=a.actor.full_name if a.actor else "System",
                event_type=a.event_type,
                summary=a.summary,
                metadata_json=a.metadata_json,
                created_at=a.created_at,
            )
            for a in task.activities
        ],
        blocked_by=[
            TaskBlockingSummary(
                dependency_id=d.id,
                depends_on_task_id=d.depends_on_task_id,
                title=d.blocking_task.title,
                status=d.blocking_task.status,
            )
            for d in blocked_by_rows
        ],
        blocks=[
            TaskBlocksSummary(
                dependency_id=d.id,
                task_id=dep_task.id,
                title=dep_task.title,
                status=dep_task.status,
            )
            for d, dep_task in blocks_rows
        ],
        subtasks=[
            _to_task_read(
                st,
                subtask_stats=sub_stats,
                blocked_task_ids=blocked_ids,
                include_project_meta=include_proj,
            )
            for st in sorted(task.subtasks, key=lambda x: x.created_at)
        ],
    )


async def update_task(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    task_id: uuid.UUID,
    payload: TaskUpdate,
    ip_address: str,
    commit: bool = True,
) -> TaskRead:
    task = await _require_task_access(
        session, tenant=tenant, task_id=task_id, require_write=True
    )

    changes: list[str] = []
    old_assignee = task.assignee_user_id
    old_status = task.status

    if payload.title is not None and payload.title.strip() != task.title:
        task.title = payload.title.strip()
        changes.append("title")
    if payload.description is not None and payload.description.strip() != task.description:
        task.description = payload.description.strip()
        changes.append("description")
    if payload.priority is not None and payload.priority != task.priority:
        task.priority = payload.priority
        changes.append(f"priority->{task.priority}")

    if payload.clear_start_date:
        if task.start_date is not None:
            task.start_date = None
            changes.append("start_date cleared")
    elif payload.start_date is not None and payload.start_date != task.start_date:
        task.start_date = payload.start_date
        changes.append("start_date")

    if payload.clear_due_at:
        if task.due_at is not None:
            task.due_at = None
            changes.append("due_at cleared")
    elif payload.due_at is not None and payload.due_at != task.due_at:
        task.due_at = payload.due_at
        changes.append("due_at")

    _validate_task_dates(task.start_date, task.due_at, tenant.organization_timezone)

    if payload.clear_estimated_hours:
        if task.estimated_hours is not None:
            task.estimated_hours = None
            changes.append("estimated_hours cleared")
    elif (
        payload.estimated_hours is not None
        and payload.estimated_hours != task.estimated_hours
    ):
        task.estimated_hours = payload.estimated_hours
        changes.append("estimated_hours")

    if payload.clear_recurrence:
        if task.recurrence_rule is not None:
            task.recurrence_rule = None
            changes.append("recurrence cleared")
    elif payload.recurrence_rule is not None and payload.recurrence_rule != task.recurrence_rule:
        task.recurrence_rule = payload.recurrence_rule
        changes.append("recurrence")

    if payload.clear_project:
        if task.project_id is not None:
            task.project_id = None
            task.milestone_id = None
            if task.source_module == "projects":
                task.source_module = "tasks"
                task.source_entity_type = ""
                task.source_entity_id = None
            child_subs = (
                await session.execute(
                    select(Task).where(
                        Task.organization_id == tenant.organization_id,
                        Task.parent_task_id == task.id,
                    )
                )
            ).scalars().all()
            for sub in child_subs:
                sub.project_id = None
                sub.milestone_id = None
            changes.append("unlinked from project")
    elif payload.project_id is not None and payload.project_id != task.project_id:
        project, _ = await _validate_project_link(
            session,
            tenant=tenant,
            project_id=payload.project_id,
            milestone_id=payload.milestone_id,
            require_write=True,
        )
        task.project_id = project.id
        task.milestone_id = payload.milestone_id
        if task.source_module == "tasks":
            task.source_module = "projects"
            task.source_entity_type = "project"
            task.source_entity_id = project.id
        child_subs = (
            await session.execute(
                select(Task).where(
                    Task.organization_id == tenant.organization_id,
                    Task.parent_task_id == task.id,
                )
            )
        ).scalars().all()
        for sub in child_subs:
            sub.project_id = project.id
            sub.milestone_id = None
        changes.append(f"project->{project.code}")
    elif payload.clear_milestone:
        if task.milestone_id is not None:
            task.milestone_id = None
            changes.append("milestone cleared")
    elif payload.milestone_id is not None and payload.milestone_id != task.milestone_id:
        if task.project_id is None:
            raise ValidationError("Task must be linked to a project to set a milestone.")
        await _validate_project_link(
            session,
            tenant=tenant,
            project_id=task.project_id,
            milestone_id=payload.milestone_id,
            require_write=True,
        )
        task.milestone_id = payload.milestone_id
        changes.append("milestone")

    if payload.clear_parent_task:
        if task.parent_task_id is not None:
            task.parent_task_id = None
            changes.append("parent task cleared")
    elif payload.parent_task_id is not None and payload.parent_task_id != task.parent_task_id:
        if payload.parent_task_id == task.id:
            raise ValidationError("A task cannot be its own parent.")
        parent = await _require_task_access(
            session, tenant=tenant, task_id=payload.parent_task_id, require_write=True
        )
        if parent.parent_task_id is not None:
            raise ValidationError("Subtasks cannot be nested more than one level deep.")
        has_children = (
            await session.execute(
                select(Task.id).where(
                    Task.organization_id == tenant.organization_id,
                    Task.parent_task_id == task.id,
                ).limit(1)
            )
        ).scalar_one_or_none()
        if has_children is not None:
            raise ValidationError(
                "A task with existing subtasks cannot become a subtask."
            )
        if (
            task.project_id is not None
            and parent.project_id is not None
            and task.project_id != parent.project_id
        ):
            raise ValidationError("Subtask must belong to the same project as its parent.")
        task.parent_task_id = parent.id
        changes.append("parent_task")

    if payload.unassign:
        if task.assignee_user_id is not None:
            task.assignee_user_id = None
            changes.append("unassigned")
    elif payload.assignee_user_id is not None and payload.assignee_user_id != old_assignee:
        await _ensure_org_member(
            session,
            organization_id=tenant.organization_id,
            user_id=payload.assignee_user_id,
        )
        task.assignee_user_id = payload.assignee_user_id
        changes.append("reassigned")

    if payload.status is not None and payload.status != old_status:
        if payload.status not in _VALID_STATUSES:
            raise ValidationError(f"Unsupported task status '{payload.status}'.")
        allowed_next = _VALID_TASK_TRANSITIONS.get(old_status, frozenset())
        if payload.status not in allowed_next:
            if old_status == "cancelled" and payload.status == "completed":
                raise ConflictError(
                    "Cancelled tasks must be reopened to To Do or In Progress before completion."
                )
            if old_status == "blocked" and payload.status == "completed":
                raise ConflictError(
                    "Blocked tasks must be moved to To Do or In Progress before completion."
                )
            raise ConflictError(
                f"Cannot transition task from '{old_status}' to '{payload.status}'."
            )

        if payload.status == "completed":
            incomplete_blockers = (
                await session.execute(
                    select(Task.title)
                    .join(TaskDependency, TaskDependency.depends_on_task_id == Task.id)
                    .where(
                        TaskDependency.organization_id == tenant.organization_id,
                        TaskDependency.task_id == task.id,
                        Task.status.notin_(("completed", "cancelled")),
                    )
                )
            ).scalars().all()
            if incomplete_blockers:
                raise ConflictError(
                    "Cannot complete task while blocking dependencies remain open: "
                    f"{', '.join(incomplete_blockers)}."
                )
            task.completed_at = datetime.now(UTC)
        else:
            task.completed_at = None
        task.status = payload.status
        changes.append(f"status:{old_status}->{payload.status}")

    if payload.label_ids is not None:
        labels = await _load_tenant_labels(
            session,
            organization_id=tenant.organization_id,
            label_ids=payload.label_ids,
        )
        existing_links = (
            await session.execute(
                select(TaskLabelLink).where(TaskLabelLink.task_id == task.id)
            )
        ).scalars().all()
        for link in existing_links:
            await session.delete(link)
        await session.flush()
        for label in labels:
            session.add(TaskLabelLink(task_id=task.id, label_id=label.id))
        changes.append("labels")

    if task.assignee_user_id and task.assignee_user_id != old_assignee and (
        task.assignee_user_id != tenant.user_id
    ):
        await create_notification_if_absent(
            session,
            organization_id=tenant.organization_id,
            recipient_user_id=task.assignee_user_id,
            category="task",
            title=f"Task assigned to you: {task.title}",
            body=f"Status: {task.status.replace('_', ' ')}, Priority: {task.priority}.",
            action_url=f"/app/tasks/{task.id}",
            required_permission="tasks.read",
        )

    if old_status != task.status and task.status in {"completed", "blocked"}:
        recipients: set[uuid.UUID] = set()
        if task.created_by_user_id and task.created_by_user_id != tenant.user_id:
            recipients.add(task.created_by_user_id)
        if task.assignee_user_id and task.assignee_user_id != tenant.user_id:
            recipients.add(task.assignee_user_id)
        if task.project_id is not None and task.project is not None and (
            task.project.owner_user_id and task.project.owner_user_id != tenant.user_id
        ):
            recipients.add(task.project.owner_user_id)
        for recipient_id in recipients:
            await create_notification_if_absent(
                session,
                organization_id=tenant.organization_id,
                recipient_user_id=recipient_id,
                category="task",
                title=(
                    f"Task completed: {task.title}"
                    if task.status == "completed"
                    else f"Task blocked: {task.title}"
                ),
                body=f"Updated status: {task.status.replace('_', ' ')}.",
                action_url=f"/app/tasks/{task.id}",
                required_permission="tasks.read",
            )

    if old_status != task.status and task.project_id is not None:
        session.add(
            ProjectActivity(
                organization_id=tenant.organization_id,
                project_id=task.project_id,
                actor_user_id=tenant.user_id,
                event_type=(
                    "project.task_completed"
                    if task.status == "completed"
                    else "project.task_status_changed"
                ),
                summary=f"Task '{task.title}' moved to {task.status.replace('_', ' ')}",
                metadata_json={"task_id": str(task.id), "status": task.status},
            )
        )

    # Spawn next recurring occurrence on first transition into completed
    if (
        old_status != "completed"
        and task.status == "completed"
        and task.recurrence_rule is not None
    ):
        next_due = _next_due(task.due_at, task.recurrence_rule)
        next_task = Task(
            organization_id=tenant.organization_id,
            title=task.title,
            description=task.description,
            status="todo",
            priority=task.priority,
            due_at=next_due,
            estimated_hours=task.estimated_hours,
            assignee_user_id=task.assignee_user_id,
            created_by_user_id=tenant.user_id,
            source_module=task.source_module,
            source_entity_type=task.source_entity_type,
            source_entity_id=task.source_entity_id,
            project_id=task.project_id,
            milestone_id=task.milestone_id,
            recurrence_rule=task.recurrence_rule,
        )
        session.add(next_task)
        await session.flush()
        session.add(
            TaskActivity(
                organization_id=tenant.organization_id,
                task_id=next_task.id,
                actor_user_id=tenant.user_id,
                event_type="task.recurred",
                summary=f"Generated from recurring task '{task.title}'",
                metadata_json={"previous_task_id": str(task.id)},
            )
        )

    if changes:
        session.add(
            TaskActivity(
                organization_id=tenant.organization_id,
                task_id=task.id,
                actor_user_id=tenant.user_id,
                event_type="task.updated",
                summary=f"Updated {', '.join(changes)}",
                metadata_json={"changes": changes},
            )
        )
        await record_audit_event(
            session,
            action="task.update",
            entity_type="task",
            entity_id=str(task.id),
            organization_id=tenant.organization_id,
            actor_user_id=tenant.user_id,
            ip_address=ip_address,
            metadata={"changes": changes},
        )
        if any(
            c in {"assigned", "reassigned"} or c.startswith("assignee")
            for c in changes
        ) and task.assignee_user_id is not None:
            await dispatch_workflow_event(
                session,
                organization_id=tenant.organization_id,
                event_type="task.assigned",
                event_id=f"task.assigned:{task.id}:{task.assignee_user_id}:{len(changes)}",
                payload={
                    "task_id": str(task.id),
                    "title": task.title,
                    "priority": task.priority,
                    "assignee_user_id": str(task.assignee_user_id),
                },
                tenant=tenant,
            )

    if commit:
        await session.commit()
    else:
        await session.flush()
    loaded = await _load_task_with_relations(
        session, organization_id=tenant.organization_id, task_id=task.id
    )
    if loaded is None:
        raise NotFoundError("Updated task could not be reloaded.")
    sub_stats, blocked_ids = await batch_task_extras(
        session, organization_id=tenant.organization_id, task_ids=[loaded.id]
    )
    include_proj = "projects" in tenant.enabled_modules and "projects.read" in tenant.permissions
    return _to_task_read(
        loaded,
        subtask_stats=sub_stats,
        blocked_task_ids=blocked_ids,
        include_project_meta=include_proj,
    )


async def delete_task(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    task_id: uuid.UUID,
    ip_address: str,
) -> None:
    task = await _require_task_access(
        session, tenant=tenant, task_id=task_id, require_write=True
    )

    subtask_ids = list(
        (
            await session.execute(
                select(Task.id).where(
                    Task.organization_id == tenant.organization_id,
                    Task.parent_task_id == task.id,
                )
            )
        ).scalars().all()
    )
    target_ids = [task.id, *subtask_ids]
    dependents = (
        await session.execute(
            select(Task.title)
            .join(TaskDependency, TaskDependency.task_id == Task.id)
            .where(
                TaskDependency.organization_id == tenant.organization_id,
                TaskDependency.depends_on_task_id.in_(target_ids),
                TaskDependency.task_id.notin_(target_ids),
            )
        )
    ).scalars().all()
    if dependents:
        raise ConflictError(
            "Cannot delete task because other tasks depend on it: "
            f"{', '.join(dependents)}."
        )

    title = task.title
    project_id = task.project_id
    await session.delete(task)
    if project_id is not None:
        session.add(
            ProjectActivity(
                organization_id=tenant.organization_id,
                project_id=project_id,
                actor_user_id=tenant.user_id,
                event_type="project.task_deleted",
                summary=f"Removed task '{title}'",
            )
        )
    await record_audit_event(
        session,
        action="task.delete",
        entity_type="task",
        entity_id=str(task_id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"title": title},
    )
    await session.commit()


async def add_task_comment(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    task_id: uuid.UUID,
    payload: TaskCommentCreate,
    ip_address: str,
) -> TaskCommentRead:
    task = await _require_task_access(
        session, tenant=tenant, task_id=task_id, require_write=True
    )

    comment = TaskComment(
        organization_id=tenant.organization_id,
        task_id=task.id,
        author_user_id=tenant.user_id,
        body=payload.body.strip(),
    )
    session.add(comment)
    await session.flush()

    session.add(
        TaskActivity(
            organization_id=tenant.organization_id,
            task_id=task.id,
            actor_user_id=tenant.user_id,
            event_type="task.comment",
            summary="Added a comment",
            metadata_json={"comment_id": str(comment.id)},
        )
    )
    recipients: set[uuid.UUID] = set()
    if task.assignee_user_id and task.assignee_user_id != tenant.user_id:
        recipients.add(task.assignee_user_id)
    if task.created_by_user_id and task.created_by_user_id != tenant.user_id:
        recipients.add(task.created_by_user_id)
    for recipient_id in recipients:
        await create_notification_if_absent(
            session,
            organization_id=tenant.organization_id,
            recipient_user_id=recipient_id,
            category="task",
            title=f"New comment on: {task.title}",
            body=comment.body[:120],
            action_url=f"/app/tasks/{task.id}",
            required_permission="tasks.read",
        )

    await record_audit_event(
        session,
        action="task.comment",
        entity_type="task",
        entity_id=str(task.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
    )
    await session.commit()

    loaded = (
        await session.execute(
            select(TaskComment)
            .where(TaskComment.id == comment.id)
            .options(selectinload(TaskComment.author))
        )
    ).scalar_one()
    return TaskCommentRead(
        id=loaded.id,
        task_id=loaded.task_id,
        author_user_id=loaded.author_user_id,
        author_name=loaded.author.full_name if loaded.author else "System",
        body=loaded.body,
        created_at=loaded.created_at,
        updated_at=loaded.updated_at,
        is_edited=False,
    )


async def update_task_comment(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    task_id: uuid.UUID,
    comment_id: uuid.UUID,
    payload: TaskCommentUpdate,
) -> TaskCommentRead:
    await _require_task_access(
        session, tenant=tenant, task_id=task_id, require_write=True
    )
    comment = (
        await session.execute(
            select(TaskComment)
            .where(
                TaskComment.id == comment_id,
                TaskComment.task_id == task_id,
                TaskComment.organization_id == tenant.organization_id,
            )
            .options(selectinload(TaskComment.author))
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
        session.add(
            TaskActivity(
                organization_id=tenant.organization_id,
                task_id=task_id,
                actor_user_id=tenant.user_id,
                event_type="task.comment_edited",
                summary="Edited a comment",
                metadata_json={"comment_id": str(comment.id)},
            )
        )
        await record_audit_event(
            session,
            action="task.comment.update",
            entity_type="task",
            entity_id=str(task_id),
            organization_id=tenant.organization_id,
            actor_user_id=tenant.user_id,
            metadata={"comment_id": str(comment.id)},
        )
        await session.commit()
        await session.refresh(comment)

    return TaskCommentRead(
        id=comment.id,
        task_id=comment.task_id,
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


async def delete_task_comment(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    task_id: uuid.UUID,
    comment_id: uuid.UUID,
) -> None:
    await _require_task_access(
        session, tenant=tenant, task_id=task_id, require_write=True
    )
    comment = (
        await session.execute(
            select(TaskComment).where(
                TaskComment.id == comment_id,
                TaskComment.task_id == task_id,
                TaskComment.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if comment is None:
        raise NotFoundError("Comment was not found.")
    if comment.author_user_id != tenant.user_id and "tasks.delete" not in tenant.permissions:
        raise AuthorizationError("You can only delete your own comments.")

    await session.delete(comment)
    session.add(
        TaskActivity(
            organization_id=tenant.organization_id,
            task_id=task_id,
            actor_user_id=tenant.user_id,
            event_type="task.comment_deleted",
            summary="Deleted a comment",
        )
    )
    await record_audit_event(
        session,
        action="task.comment.delete",
        entity_type="task",
        entity_id=str(task_id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        metadata={"comment_id": str(comment_id)},
    )
    await session.commit()


async def add_task_dependency(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    task_id: uuid.UUID,
    payload: TaskDependencyCreate,
) -> TaskBlockingSummary:
    if task_id == payload.depends_on_task_id:
        raise ValidationError("A task cannot depend on itself.")

    task = await _require_task_access(
        session, tenant=tenant, task_id=task_id, require_write=True
    )
    blocker = await _require_task_access(
        session, tenant=tenant, task_id=payload.depends_on_task_id, require_write=False
    )

    existing = (
        await session.execute(
            select(TaskDependency).where(
                TaskDependency.task_id == task_id,
                TaskDependency.depends_on_task_id == payload.depends_on_task_id,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError("This task dependency already exists.")

    all_deps = (
        await session.execute(
            select(TaskDependency.task_id, TaskDependency.depends_on_task_id).where(
                TaskDependency.organization_id == tenant.organization_id
            )
        )
    ).all()
    graph: dict[uuid.UUID, list[uuid.UUID]] = {}
    for row in all_deps:
        graph.setdefault(row.task_id, []).append(row.depends_on_task_id)

    queue: deque[uuid.UUID] = deque([payload.depends_on_task_id])
    visited: set[uuid.UUID] = set()
    while queue:
        cur = queue.popleft()
        if cur == task_id:
            raise ConflictError("Circular task dependency detected.")
        if cur in visited:
            continue
        visited.add(cur)
        for nxt in graph.get(cur, []):
            queue.append(nxt)

    dep = TaskDependency(
        organization_id=tenant.organization_id,
        task_id=task.id,
        depends_on_task_id=blocker.id,
    )
    session.add(dep)
    session.add(
        TaskActivity(
            organization_id=tenant.organization_id,
            task_id=task.id,
            actor_user_id=tenant.user_id,
            event_type="task.dependency_added",
            summary=f"Blocked by '{blocker.title}'",
            metadata_json={"depends_on_task_id": str(blocker.id)},
        )
    )
    await record_audit_event(
        session,
        action="task.dependency.add",
        entity_type="task",
        entity_id=str(task.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        metadata={"depends_on_task_id": str(blocker.id)},
    )
    await session.commit()
    await session.refresh(dep)

    return TaskBlockingSummary(
        dependency_id=dep.id,
        depends_on_task_id=blocker.id,
        title=blocker.title,
        status=blocker.status,
    )


async def remove_task_dependency(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    task_id: uuid.UUID,
    dependency_id: uuid.UUID,
) -> None:
    await _require_task_access(
        session, tenant=tenant, task_id=task_id, require_write=True
    )
    dep = (
        await session.execute(
            select(TaskDependency).where(
                TaskDependency.id == dependency_id,
                TaskDependency.task_id == task_id,
                TaskDependency.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if dep is None:
        raise NotFoundError("Task dependency was not found.")
    await session.delete(dep)
    session.add(
        TaskActivity(
            organization_id=tenant.organization_id,
            task_id=task_id,
            actor_user_id=tenant.user_id,
            event_type="task.dependency_removed",
            summary="Removed blocking dependency",
        )
    )
    await record_audit_event(
        session,
        action="task.dependency.remove",
        entity_type="task",
        entity_id=str(task_id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        metadata={"dependency_id": str(dependency_id)},
    )
    await session.commit()


async def list_labels(
    session: AsyncSession, *, tenant: TenantContext
) -> list[TaskLabelRead]:
    rows = (
        await session.execute(
            select(TaskLabel)
            .where(TaskLabel.organization_id == tenant.organization_id)
            .order_by(TaskLabel.name.asc())
        )
    ).scalars().all()
    return [TaskLabelRead.model_validate(r, from_attributes=True) for r in rows]


async def create_label(
    session: AsyncSession, *, tenant: TenantContext, payload: TaskLabelCreate
) -> TaskLabelRead:
    name = payload.name.strip()
    existing = (
        await session.execute(
            select(TaskLabel).where(
                TaskLabel.organization_id == tenant.organization_id,
                TaskLabel.name == name,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError(f"Task label '{name}' already exists.")
    label = TaskLabel(
        organization_id=tenant.organization_id,
        name=name,
        color=payload.color.strip(),
    )
    session.add(label)
    await session.flush()
    await record_audit_event(
        session,
        action="task.label.create",
        entity_type="task_label",
        entity_id=str(label.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        metadata={"name": label.name},
    )
    await session.commit()
    await session.refresh(label)
    return TaskLabelRead.model_validate(label, from_attributes=True)


async def sync_task_deadline_notifications(
    session: AsyncSession, *, tenant: TenantContext
) -> int:
    """Emit idempotent due-soon and overdue in-app notifications for accessible tasks."""
    now = datetime.now(UTC)
    today = org_today(tenant.organization_timezone, now_utc=now)
    soon_cutoff = now + timedelta(hours=48)
    filters: list[ColumnElement[bool]] = [
        Task.organization_id == tenant.organization_id,
        Task.status.not_in(["completed", "cancelled"]),
        Task.due_at.is_not(None),
        Task.due_at <= soon_cutoff,
    ]
    clause = accessible_task_clause(tenant)
    if clause is not None:
        filters.append(clause)

    tasks = (await session.execute(select(Task).where(*filters))).scalars().all()
    created = 0
    for task in tasks:
        recipient_id = task.assignee_user_id or task.created_by_user_id
        if recipient_id is None:
            continue
        due_utc = as_utc(task.due_at)
        if due_utc is None:
            continue
        is_over = due_utc < now
        notif = await create_notification_if_absent(
            session,
            organization_id=tenant.organization_id,
            recipient_user_id=recipient_id,
            category="task",
            title=(
                f"Overdue task: {task.title}"
                if is_over
                else f"Task due soon: {task.title}"
            ),
            body=(
                f"Due {due_utc.astimezone(safe_zoneinfo(tenant.organization_timezone)).date()}"
                f" · Priority: {task.priority}."
            ),
            action_url=f"/app/tasks/{task.id}",
            required_permission="tasks.read",
            dedup_key=(
                f"task-overdue:{task.id}:{today.isoformat()}"
                if is_over
                else f"task-due-soon:{task.id}:{today.isoformat()}"
            ),
        )
        if notif is not None:
            created += 1
        if is_over:
            await dispatch_workflow_event(
                session,
                organization_id=tenant.organization_id,
                event_type="task.overdue",
                event_id=f"task.overdue:{task.id}:{today.isoformat()}",
                payload={
                    "task_id": str(task.id),
                    "title": task.title,
                    "priority": task.priority,
                    "assignee_user_id": (
                        str(task.assignee_user_id) if task.assignee_user_id else None
                    ),
                },
                tenant=tenant,
            )

    if created > 0 or tasks:
        await session.commit()
    return created
