"""Shared Task Management service used across general operations, CRM, and Projects."""

from __future__ import annotations

import uuid
from collections import deque
from datetime import UTC, datetime, timedelta

from sqlalchemy import asc, desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.core.errors import ConflictError, NotFoundError, ValidationError
from nbos.db.models import (
    Membership,
    Task,
    TaskActivity,
    TaskComment,
    TaskDependency,
    TaskLabel,
    TaskLabelLink,
)
from nbos.db.repository import TenantContext, TenantScopedRepository
from nbos.schemas.tasks import (
    TaskActivityRead,
    TaskBlockingSummary,
    TaskCommentCreate,
    TaskCommentRead,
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
from nbos.services.audit_service import record_audit_event
from nbos.services.notification_service import create_notification

_VALID_STATUSES = frozenset({"todo", "in_progress", "in_review", "completed", "cancelled"})


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


def _is_overdue(task: Task, now: datetime) -> bool:
    due = _as_utc(task.due_at)
    return (
        due is not None
        and due < now
        and task.status not in {"completed", "cancelled"}
    )


def _next_due(current_due: datetime | None, rule: str) -> datetime:
    base = _as_utc(current_due) or datetime.now(UTC)
    if rule == "daily":
        return base + timedelta(days=1)
    if rule == "weekly":
        return base + timedelta(days=7)
    # monthly: preserve calendar day where valid, capping at day 28 for month-end safety
    next_month = base.month + 1
    next_year = base.year + (1 if next_month > 12 else 0)
    month_num = 1 if next_month > 12 else next_month
    return base.replace(year=next_year, month=month_num, day=min(base.day, 28))


async def _ensure_org_member(
    session: AsyncSession, *, organization_id: uuid.UUID, user_id: uuid.UUID
) -> Membership:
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
        raise ValidationError("Assignee must be an active member of this organization.")
    return member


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


def _to_task_read(task: Task) -> TaskRead:
    now = datetime.now(UTC)
    labels = [
        TaskLabelRead(
            id=link.label.id,
            organization_id=link.label.organization_id,
            name=link.label.name,
            color=link.label.color,
            created_at=link.label.created_at,
        )
        for link in task.label_links
        if link.label is not None
    ]
    return TaskRead(
        id=task.id,
        organization_id=task.organization_id,
        title=task.title,
        description=task.description,
        status=task.status,
        priority=task.priority,
        due_at=task.due_at,
        completed_at=task.completed_at,
        assignee_user_id=task.assignee_user_id,
        assignee_name=task.assignee.full_name if task.assignee else None,
        created_by_user_id=task.created_by_user_id,
        source_module=task.source_module,
        source_entity_type=task.source_entity_type,
        source_entity_id=task.source_entity_id,
        recurrence_rule=task.recurrence_rule,
        is_overdue=_is_overdue(task, now),
        labels=labels,
        created_at=task.created_at,
        updated_at=task.updated_at,
    )


async def _load_task_with_relations(
    session: AsyncSession, *, organization_id: uuid.UUID, task_id: uuid.UUID
) -> Task | None:
    stmt = (
        select(Task)
        .where(Task.id == task_id, Task.organization_id == organization_id)
        .options(
            selectinload(Task.assignee),
            selectinload(Task.label_links).selectinload(TaskLabelLink.label),
        )
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def create_task_internal(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: TaskCreate,
    ip_address: str,
) -> Task:
    """Create a task within an open transaction (reused by CRM and Projects)."""
    if payload.status not in _VALID_STATUSES:
        raise ValidationError(f"Unsupported task status '{payload.status}'.")

    if payload.assignee_user_id is not None:
        await _ensure_org_member(
            session,
            organization_id=tenant.organization_id,
            user_id=payload.assignee_user_id,
        )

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
        due_at=payload.due_at,
        completed_at=completed_at,
        assignee_user_id=payload.assignee_user_id,
        created_by_user_id=tenant.user_id,
        source_module=payload.source_module,
        source_entity_type=payload.source_entity_type,
        source_entity_id=payload.source_entity_id,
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

    if task.assignee_user_id and task.assignee_user_id != tenant.user_id:
        await create_notification(
            session,
            organization_id=tenant.organization_id,
            recipient_user_id=task.assignee_user_id,
            category="task",
            title=f"Assigned task: {task.title}",
            body=f"Priority: {task.priority}.",
            action_url=f"/app/tasks/{task.id}",
            required_permission="tasks.read",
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
            "assignee_user_id": str(task.assignee_user_id) if task.assignee_user_id else None,
        },
    )
    return task


async def create_task(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: TaskCreate,
    ip_address: str,
) -> TaskRead:
    task = await create_task_internal(
        session, tenant=tenant, payload=payload, ip_address=ip_address
    )
    await session.commit()
    loaded = await _load_task_with_relations(
        session, organization_id=tenant.organization_id, task_id=task.id
    )
    if loaded is None:
        raise NotFoundError("Created task could not be reloaded.")
    return _to_task_read(loaded)


async def list_tasks(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    view: str = "all",
    status: str | None = None,
    priority: str | None = None,
    assignee_id: uuid.UUID | None = None,
    source_module: str | None = None,
    source_entity_id: uuid.UUID | None = None,
    label_id: uuid.UUID | None = None,
    search: str | None = None,
    sort_by: str = "created_at",
    sort_dir: str = "desc",
    limit: int = 50,
    offset: int = 0,
) -> TaskListResponse:
    now = datetime.now(UTC)
    stmt = (
        select(Task)
        .where(Task.organization_id == tenant.organization_id)
        .options(
            selectinload(Task.assignee),
            selectinload(Task.label_links).selectinload(TaskLabelLink.label),
        )
    )
    count_stmt = select(func.count(Task.id)).where(
        Task.organization_id == tenant.organization_id
    )

    filters = []
    if view == "my" or view == "assigned":
        filters.append(Task.assignee_user_id == tenant.user_id)
    elif view == "team":
        filters.append(Task.assignee_user_id.is_not(None))
    elif view == "overdue":
        filters.append(Task.due_at.is_not(None))
        filters.append(Task.due_at < now)
        filters.append(Task.status.not_in(["completed", "cancelled"]))
    elif view == "completed":
        filters.append(Task.status == "completed")

    if status:
        filters.append(Task.status == status)
    if priority:
        filters.append(Task.priority == priority)
    if assignee_id:
        filters.append(Task.assignee_user_id == assignee_id)
    if source_module:
        filters.append(Task.source_module == source_module)
    if source_entity_id:
        filters.append(Task.source_entity_id == source_entity_id)
    if label_id:
        sub = select(TaskLabelLink.task_id).where(TaskLabelLink.label_id == label_id)
        filters.append(Task.id.in_(sub))
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        filters.append(or_(Task.title.ilike(pattern), Task.description.ilike(pattern)))

    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    sort_columns = {
        "due_at": Task.due_at,
        "priority": Task.priority,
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

    # Tenant summary across all tasks in this organization
    all_rows = (
        await session.execute(
            select(Task.status, Task.due_at).where(
                Task.organization_id == tenant.organization_id
            )
        )
    ).all()
    summary = TaskSummaryCounts(
        total=len(all_rows),
        todo=sum(1 for r in all_rows if r.status == "todo"),
        in_progress=sum(1 for r in all_rows if r.status == "in_progress"),
        in_review=sum(1 for r in all_rows if r.status == "in_review"),
        completed=sum(1 for r in all_rows if r.status == "completed"),
        overdue=sum(
            1
            for r in all_rows
            if r.due_at is not None
            and (_as_utc(r.due_at) or now) < now
            and r.status not in {"completed", "cancelled"}
        ),
    )

    return TaskListResponse(
        items=[_to_task_read(t) for t in rows],
        total=total,
        limit=limit,
        offset=offset,
        summary=summary,
    )


async def get_task_detail(
    session: AsyncSession, *, tenant: TenantContext, task_id: uuid.UUID
) -> TaskDetailRead:
    stmt = (
        select(Task)
        .where(Task.id == task_id, Task.organization_id == tenant.organization_id)
        .options(
            selectinload(Task.assignee),
            selectinload(Task.label_links).selectinload(TaskLabelLink.label),
            selectinload(Task.comments).selectinload(TaskComment.author),
            selectinload(Task.activities).selectinload(TaskActivity.actor),
        )
    )
    task = (await session.execute(stmt)).scalar_one_or_none()
    if task is None:
        raise NotFoundError("Task was not found.")

    deps = (
        await session.execute(
            select(TaskDependency)
            .where(
                TaskDependency.organization_id == tenant.organization_id,
                TaskDependency.task_id == task.id,
            )
            .options(selectinload(TaskDependency.blocking_task))
        )
    ).scalars().all()

    base = _to_task_read(task)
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
            for d in deps
        ],
    )


async def update_task(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    task_id: uuid.UUID,
    payload: TaskUpdate,
    ip_address: str,
) -> TaskRead:
    repo = TenantScopedRepository(session, Task)
    task = await repo.get_by_id(tenant, task_id)
    if task is None:
        raise NotFoundError("Task was not found.")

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
    if payload.clear_due_at:
        task.due_at = None
        changes.append("due_at cleared")
    elif payload.due_at is not None:
        task.due_at = payload.due_at
        changes.append("due_at")

    if payload.clear_recurrence:
        task.recurrence_rule = None
    elif payload.recurrence_rule is not None:
        task.recurrence_rule = payload.recurrence_rule

    if payload.unassign:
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
        if old_status == "cancelled" and payload.status == "completed":
            raise ConflictError(
                "Cancelled tasks must be reopened to To Do or In Progress before completion."
            )
        if payload.status == "completed":
            incomplete_blockers = (
                await session.execute(
                    select(Task.title)
                    .join(TaskDependency, TaskDependency.depends_on_task_id == Task.id)
                    .where(
                        TaskDependency.organization_id == tenant.organization_id,
                        TaskDependency.task_id == task.id,
                        Task.status != "completed",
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
        await create_notification(
            session,
            organization_id=tenant.organization_id,
            recipient_user_id=task.assignee_user_id,
            category="task",
            title=f"Task assigned to you: {task.title}",
            body=f"Status: {task.status}, Priority: {task.priority}.",
            action_url=f"/app/tasks/{task.id}",
            required_permission="tasks.read",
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
            assignee_user_id=task.assignee_user_id,
            created_by_user_id=tenant.user_id,
            source_module=task.source_module,
            source_entity_type=task.source_entity_type,
            source_entity_id=task.source_entity_id,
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

    await session.commit()
    loaded = await _load_task_with_relations(
        session, organization_id=tenant.organization_id, task_id=task.id
    )
    if loaded is None:
        raise NotFoundError("Updated task could not be reloaded.")
    return _to_task_read(loaded)


async def delete_task(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    task_id: uuid.UUID,
    ip_address: str,
) -> None:
    repo = TenantScopedRepository(session, Task)
    task = await repo.get_by_id(tenant, task_id)
    if task is None:
        raise NotFoundError("Task was not found.")

    dependents = (
        await session.execute(
            select(Task.title)
            .join(TaskDependency, TaskDependency.task_id == Task.id)
            .where(
                TaskDependency.organization_id == tenant.organization_id,
                TaskDependency.depends_on_task_id == task.id,
            )
        )
    ).scalars().all()
    if dependents:
        raise ConflictError(
            "Cannot delete task because other tasks depend on it: "
            f"{', '.join(dependents)}."
        )

    title = task.title
    await session.delete(task)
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
    repo = TenantScopedRepository(session, Task)
    task = await repo.get_by_id(tenant, task_id)
    if task is None:
        raise NotFoundError("Task was not found.")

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
    if task.assignee_user_id and task.assignee_user_id != tenant.user_id:
        await create_notification(
            session,
            organization_id=tenant.organization_id,
            recipient_user_id=task.assignee_user_id,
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
    )


async def add_task_dependency(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    task_id: uuid.UUID,
    payload: TaskDependencyCreate,
) -> TaskBlockingSummary:
    if task_id == payload.depends_on_task_id:
        raise ValidationError("A task cannot depend on itself.")

    repo = TenantScopedRepository(session, Task)
    task = await repo.get_by_id(tenant, task_id)
    blocker = await repo.get_by_id(tenant, payload.depends_on_task_id)
    if task is None or blocker is None:
        raise NotFoundError("Both tasks must exist within this organization.")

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

    # Cycle detection: check if blocker transitively depends on task_id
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
    await session.commit()
    await session.refresh(label)
    return TaskLabelRead.model_validate(label, from_attributes=True)
