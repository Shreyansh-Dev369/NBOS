"""Shared Task Management REST API router."""

from __future__ import annotations

import uuid
from datetime import date

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, require_module, require_permission
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.tasks import (
    TaskBlockingSummary,
    TaskCommentCreate,
    TaskCommentRead,
    TaskCommentUpdate,
    TaskCreate,
    TaskDependencyCreate,
    TaskDetailRead,
    TaskLabelCreate,
    TaskLabelRead,
    TaskListResponse,
    TaskNotificationSyncResponse,
    TaskRead,
    TaskUpdate,
)
from nbos.services.task_service import (
    add_task_comment,
    add_task_dependency,
    create_label,
    create_task,
    delete_task,
    delete_task_comment,
    get_task_detail,
    list_labels,
    list_tasks,
    remove_task_dependency,
    sync_task_deadline_notifications,
    update_task,
    update_task_comment,
)

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/tasks",
    tags=["Tasks"],
    dependencies=[Depends(require_module("tasks"))],
)


@router.get("/labels", response_model=list[TaskLabelRead])
async def list_labels_endpoint(
    tenant: TenantContext = Depends(require_permission("tasks.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[TaskLabelRead]:
    return await list_labels(session, tenant=tenant)


@router.post("/labels", response_model=TaskLabelRead, status_code=status.HTTP_201_CREATED)
async def create_label_endpoint(
    payload: TaskLabelCreate,
    tenant: TenantContext = Depends(require_permission("tasks.write")),
    session: AsyncSession = Depends(get_db_session),
) -> TaskLabelRead:
    return await create_label(session, tenant=tenant, payload=payload)


@router.post(
    "/notifications/sync-deadlines",
    response_model=TaskNotificationSyncResponse,
)
async def sync_task_deadlines_endpoint(
    tenant: TenantContext = Depends(require_permission("tasks.write")),
    session: AsyncSession = Depends(get_db_session),
) -> TaskNotificationSyncResponse:
    count = await sync_task_deadline_notifications(session, tenant=tenant)
    return TaskNotificationSyncResponse(notifications_created=count)


@router.get("", response_model=TaskListResponse)
async def list_tasks_endpoint(
    view: str = Query(
        default="all",
        pattern=r"^(all|my|assigned|created_by_me|team|upcoming|overdue|completed|attention)$",
    ),
    status_filter: str | None = Query(default=None, alias="status"),
    priority: str | None = Query(default=None),
    assignee_id: uuid.UUID | None = Query(default=None),
    creator_id: uuid.UUID | None = Query(default=None),
    project_id: uuid.UUID | None = Query(default=None),
    milestone_id: uuid.UUID | None = Query(default=None),
    source_module: str | None = Query(default=None),
    source_entity_id: uuid.UUID | None = Query(default=None),
    label_id: uuid.UUID | None = Query(default=None),
    due_from: date | None = Query(default=None),
    due_to: date | None = Query(default=None),
    search: str | None = Query(default=None),
    sort_by: str = Query(
        default="created_at",
        pattern=r"^(due_at|priority|created_at|updated_at|status)$",
    ),
    sort_dir: str = Query(default="desc", pattern=r"^(asc|desc)$"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("tasks.read")),
    session: AsyncSession = Depends(get_db_session),
) -> TaskListResponse:
    return await list_tasks(
        session,
        tenant=tenant,
        view=view,
        status=status_filter,
        priority=priority,
        assignee_id=assignee_id,
        creator_id=creator_id,
        project_id=project_id,
        milestone_id=milestone_id,
        source_module=source_module,
        source_entity_id=source_entity_id,
        label_id=label_id,
        due_from=due_from,
        due_to=due_to,
        search=search,
        sort_by=sort_by,
        sort_dir=sort_dir,
        limit=limit,
        offset=offset,
    )


@router.post("", response_model=TaskRead, status_code=status.HTTP_201_CREATED)
async def create_task_endpoint(
    payload: TaskCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("tasks.write")),
    session: AsyncSession = Depends(get_db_session),
) -> TaskRead:
    return await create_task(
        session,
        tenant=tenant,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.get("/{task_id}", response_model=TaskDetailRead)
async def get_task_endpoint(
    task_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("tasks.read")),
    session: AsyncSession = Depends(get_db_session),
) -> TaskDetailRead:
    return await get_task_detail(session, tenant=tenant, task_id=task_id)


@router.patch("/{task_id}", response_model=TaskRead)
async def update_task_endpoint(
    task_id: uuid.UUID,
    payload: TaskUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("tasks.write")),
    session: AsyncSession = Depends(get_db_session),
) -> TaskRead:
    return await update_task(
        session,
        tenant=tenant,
        task_id=task_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task_endpoint(
    task_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("tasks.delete")),
    session: AsyncSession = Depends(get_db_session),
) -> Response:
    await delete_task(
        session,
        tenant=tenant,
        task_id=task_id,
        ip_address=get_client_ip(request),
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{task_id}/comments",
    response_model=TaskCommentRead,
    status_code=status.HTTP_201_CREATED,
)
async def add_comment_endpoint(
    task_id: uuid.UUID,
    payload: TaskCommentCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("tasks.write")),
    session: AsyncSession = Depends(get_db_session),
) -> TaskCommentRead:
    return await add_task_comment(
        session,
        tenant=tenant,
        task_id=task_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.patch(
    "/{task_id}/comments/{comment_id}",
    response_model=TaskCommentRead,
)
async def update_comment_endpoint(
    task_id: uuid.UUID,
    comment_id: uuid.UUID,
    payload: TaskCommentUpdate,
    tenant: TenantContext = Depends(require_permission("tasks.write")),
    session: AsyncSession = Depends(get_db_session),
) -> TaskCommentRead:
    return await update_task_comment(
        session,
        tenant=tenant,
        task_id=task_id,
        comment_id=comment_id,
        payload=payload,
    )


@router.delete(
    "/{task_id}/comments/{comment_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_comment_endpoint(
    task_id: uuid.UUID,
    comment_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("tasks.write")),
    session: AsyncSession = Depends(get_db_session),
) -> Response:
    await delete_task_comment(
        session,
        tenant=tenant,
        task_id=task_id,
        comment_id=comment_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{task_id}/dependencies",
    response_model=TaskBlockingSummary,
    status_code=status.HTTP_201_CREATED,
)
async def add_dependency_endpoint(
    task_id: uuid.UUID,
    payload: TaskDependencyCreate,
    tenant: TenantContext = Depends(require_permission("tasks.write")),
    session: AsyncSession = Depends(get_db_session),
) -> TaskBlockingSummary:
    return await add_task_dependency(
        session, tenant=tenant, task_id=task_id, payload=payload
    )


@router.delete(
    "/{task_id}/dependencies/{dependency_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_dependency_endpoint(
    task_id: uuid.UUID,
    dependency_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("tasks.write")),
    session: AsyncSession = Depends(get_db_session),
) -> Response:
    await remove_task_dependency(
        session, tenant=tenant, task_id=task_id, dependency_id=dependency_id
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
