"""Project Management service: object-level RBAC, milestones, shared tasks, derived progress."""

from __future__ import annotations

import secrets
import uuid
from datetime import UTC, datetime

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.core.errors import AuthorizationError, ConflictError, NotFoundError, ValidationError
from nbos.db.models import (
    ERPCustomer,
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
    ProjectCreate,
    ProjectDetailRead,
    ProjectMemberAdd,
    ProjectMemberRead,
    ProjectMilestoneCreate,
    ProjectMilestoneRead,
    ProjectMilestoneUpdate,
    ProjectRead,
    ProjectTaskCreate,
    ProjectUpdate,
)
from nbos.schemas.tasks import TaskCreate, TaskRead
from nbos.services.audit_service import record_audit_event
from nbos.services.notification_service import create_notification
from nbos.services.task_service import _to_task_read, create_task_internal


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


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


async def _compute_project_metrics(
    session: AsyncSession,
    *,
    organization_id: uuid.UUID,
    project_ids: list[uuid.UUID],
) -> dict[uuid.UUID, tuple[int, int, int, int, int, int]]:
    """Compute (total_tasks, completed_tasks, overdue_tasks, total_ms, completed_ms, progress)."""
    if not project_ids:
        return {}

    now = datetime.now(UTC)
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
            select(ProjectMilestone.project_id, ProjectMilestone.status).where(
                ProjectMilestone.organization_id == organization_id,
                ProjectMilestone.project_id.in_(project_ids),
            )
        )
    ).all()

    metrics: dict[uuid.UUID, tuple[int, int, int, int, int, int]] = {}
    for pid in project_ids:
        p_tasks = [t for t in tasks if t.project_id == pid and t.status != "cancelled"]
        tot_t = len(p_tasks)
        done_t = sum(1 for t in p_tasks if t.status == "completed")
        over_t = sum(
            1
            for t in p_tasks
            if t.due_at is not None
            and _as_utc(t.due_at) < now
            and t.status != "completed"
        )
        p_ms = [m for m in milestones if m.project_id == pid]
        tot_m = len(p_ms)
        done_m = sum(1 for m in p_ms if m.status == "completed")

        if tot_t > 0:
            progress = round((done_t / tot_t) * 100)
        elif tot_m > 0:
            progress = round((done_m / tot_m) * 100)
        else:
            progress = 0

        metrics[pid] = (tot_t, done_t, over_t, tot_m, done_m, progress)
    return metrics


def _to_project_read(
    project: Project,
    metric: tuple[int, int, int, int, int, int],
) -> ProjectRead:
    tot_t, done_t, over_t, tot_m, done_m, progress = metric
    return ProjectRead(
        id=project.id,
        organization_id=project.organization_id,
        code=project.code,
        name=project.name,
        description=project.description,
        status=project.status,
        owner_user_id=project.owner_user_id,
        owner_name=project.owner.full_name if project.owner else None,
        customer_id=project.customer_id,
        customer_name=project.customer.name if project.customer else None,
        start_date=project.start_date,
        target_end_date=project.target_end_date,
        total_tasks=tot_t,
        completed_tasks=done_t,
        overdue_tasks=over_t,
        total_milestones=tot_m,
        completed_milestones=done_m,
        progress_percent=progress,
        created_at=project.created_at,
        updated_at=project.updated_at,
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
            selectinload(Project.owner),
            selectinload(Project.customer),
            selectinload(Project.members).selectinload(ProjectMember.user),
            selectinload(Project.milestones),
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


async def list_projects(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    status: str | None = None,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[ProjectRead], int]:
    stmt = (
        select(Project)
        .where(Project.organization_id == tenant.organization_id)
        .options(selectinload(Project.owner), selectinload(Project.customer))
    )
    count_stmt = select(func.count(Project.id)).where(
        Project.organization_id == tenant.organization_id
    )
    filters = []
    if "projects.manage" not in tenant.permissions:
        member_project_ids = select(ProjectMember.project_id).where(
            ProjectMember.organization_id == tenant.organization_id,
            ProjectMember.user_id == tenant.user_id,
        )
        filters.append(
            or_(
                Project.owner_user_id == tenant.user_id,
                Project.id.in_(member_project_ids),
            )
        )
    if status:
        filters.append(Project.status == status)
    if search and search.strip():
        escaped = (
            search.strip()
            .replace("\\", "\\\\")
            .replace("%", "\\%")
            .replace("_", "\\_")
        )
        pat = f"%{escaped}%"
        filters.append(
            or_(
                Project.name.ilike(pat, escape="\\"),
                Project.code.ilike(pat, escape="\\"),
            )
        )

    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (
        await session.execute(
            stmt.order_by(Project.created_at.desc()).limit(limit).offset(offset)
        )
    ).scalars().all()

    metrics = await _compute_project_metrics(
        session,
        organization_id=tenant.organization_id,
        project_ids=[p.id for p in rows],
    )
    return [
        _to_project_read(p, metrics.get(p.id, (0, 0, 0, 0, 0, 0))) for p in rows
    ], total


async def create_project(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: ProjectCreate,
    ip_address: str,
) -> ProjectDetailRead:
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
    if (
        payload.customer_id is not None
        and await TenantScopedRepository(session, ERPCustomer).get_by_id(
            tenant, payload.customer_id
        )
        is None
    ):
        raise ValidationError("Customer does not belong to this organization.")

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
        owner_user_id=owner_id,
        customer_id=payload.customer_id,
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
    session.add(
        ProjectActivity(
            organization_id=tenant.organization_id,
            project_id=project.id,
            actor_user_id=tenant.user_id,
            event_type="project.created",
            summary=f"Created project '{project.name}' ({code})",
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
        metadata={"code": code},
    )
    await session.commit()
    return await get_project_detail(session, tenant=tenant, project_id=project.id)


async def get_project_detail(
    session: AsyncSession, *, tenant: TenantContext, project_id: uuid.UUID
) -> ProjectDetailRead:
    project = await _require_project_access(
        session, tenant=tenant, project_id=project_id
    )
    metrics = await _compute_project_metrics(
        session,
        organization_id=tenant.organization_id,
        project_ids=[project.id],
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
                selectinload(Task.label_links).selectinload(TaskLabelLink.label),
            )
            .order_by(Task.created_at.desc())
        )
    ).scalars().all()

    base = _to_project_read(project, metrics.get(project.id, (0, 0, 0, 0, 0, 0)))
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
            ProjectMilestoneRead.model_validate(ms, from_attributes=True)
            for ms in project.milestones
        ],
        tasks=[_to_task_read(t) for t in tasks],
        comments=[
            ProjectCommentRead(
                id=c.id,
                project_id=c.project_id,
                author_user_id=c.author_user_id,
                author_name=c.author.full_name if c.author else "System",
                body=c.body,
                created_at=c.created_at,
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
    if payload.name is not None:
        project.name = payload.name.strip()
    if payload.description is not None:
        project.description = payload.description.strip()
    if payload.status is not None:
        project.status = payload.status
    if payload.start_date is not None:
        project.start_date = payload.start_date
    if payload.target_end_date is not None:
        project.target_end_date = payload.target_end_date
    if payload.owner_user_id is not None:
        await _ensure_org_member(
            session,
            organization_id=tenant.organization_id,
            user_id=payload.owner_user_id,
        )
        project.owner_user_id = payload.owner_user_id

    session.add(
        ProjectActivity(
            organization_id=tenant.organization_id,
            project_id=project.id,
            actor_user_id=tenant.user_id,
            event_type="project.updated",
            summary=f"Updated project status/details ({project.status})",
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
    )
    await session.commit()
    return await get_project_detail(session, tenant=tenant, project_id=project.id)


async def add_project_member(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    project_id: uuid.UUID,
    payload: ProjectMemberAdd,
    ip_address: str,
) -> ProjectMemberRead:
    project = await _require_project_access(
        session, tenant=tenant, project_id=project_id, require_write=True
    )
    await _ensure_org_member(
        session, organization_id=tenant.organization_id, user_id=payload.user_id
    )
    existing = next((m for m in project.members if m.user_id == payload.user_id), None)
    if existing is not None:
        existing.project_role = payload.project_role
        member = existing
    else:
        member = ProjectMember(
            organization_id=tenant.organization_id,
            project_id=project.id,
            user_id=payload.user_id,
            project_role=payload.project_role,
        )
        session.add(member)
        await session.flush()

    session.add(
        ProjectActivity(
            organization_id=tenant.organization_id,
            project_id=project.id,
            actor_user_id=tenant.user_id,
            event_type="project.member_added",
            summary=f"Assigned member role '{payload.project_role}'",
            metadata_json={"user_id": str(payload.user_id)},
        )
    )
    if payload.user_id != tenant.user_id:
        await create_notification(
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
        action="project.member.add",
        entity_type="project",
        entity_id=str(project.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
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
    ms = ProjectMilestone(
        organization_id=tenant.organization_id,
        project_id=project.id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        due_date=payload.due_date,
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
        )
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
    await session.refresh(ms)
    return ProjectMilestoneRead.model_validate(ms, from_attributes=True)


async def update_milestone(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    project_id: uuid.UUID,
    milestone_id: uuid.UUID,
    payload: ProjectMilestoneUpdate,
) -> ProjectMilestoneRead:
    await _require_project_access(
        session, tenant=tenant, project_id=project_id, require_write=True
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
    if payload.title is not None:
        ms.title = payload.title.strip()
    if payload.due_date is not None:
        ms.due_date = payload.due_date
    if payload.status is not None:
        ms.status = payload.status
        ms.completed_at = datetime.now(UTC) if payload.status == "completed" else None

    await session.commit()
    await session.refresh(ms)
    return ProjectMilestoneRead.model_validate(ms, from_attributes=True)


async def create_project_task(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    project_id: uuid.UUID,
    payload: ProjectTaskCreate,
    ip_address: str,
) -> TaskRead:
    project = await _require_project_access(
        session, tenant=tenant, project_id=project_id, require_write=True
    )
    if payload.milestone_id is not None:
        ms = (
            await session.execute(
                select(ProjectMilestone).where(
                    ProjectMilestone.id == payload.milestone_id,
                    ProjectMilestone.project_id == project.id,
                    ProjectMilestone.organization_id == tenant.organization_id,
                )
            )
        ).scalar_one_or_none()
        if ms is None:
            raise ValidationError("Milestone does not belong to this project.")

    task = await create_task_internal(
        session,
        tenant=tenant,
        payload=TaskCreate(
            title=payload.title,
            description=payload.description,
            priority=payload.priority,
            due_at=payload.due_at,
            assignee_user_id=payload.assignee_user_id,
            source_module="projects",
            source_entity_type="project",
            source_entity_id=project.id,
        ),
        ip_address=ip_address,
    )
    task.project_id = project.id
    task.milestone_id = payload.milestone_id

    session.add(
        ProjectActivity(
            organization_id=tenant.organization_id,
            project_id=project.id,
            actor_user_id=tenant.user_id,
            event_type="project.task_created",
            summary=f"Created task '{task.title}'",
            metadata_json={"task_id": str(task.id)},
        )
    )
    await session.commit()

    loaded = (
        await session.execute(
            select(Task)
            .where(Task.id == task.id)
            .options(
                selectinload(Task.assignee),
                selectinload(Task.label_links).selectinload(TaskLabelLink.label),
            )
        )
    ).scalar_one()
    return _to_task_read(loaded)


async def add_project_comment(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    project_id: uuid.UUID,
    payload: ProjectCommentCreate,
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
    )
