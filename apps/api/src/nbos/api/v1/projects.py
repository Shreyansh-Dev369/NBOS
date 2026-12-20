"""Project Management REST API router linked to Shared Tasks."""

from __future__ import annotations

import uuid
from datetime import date

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, require_module, require_permission
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.common import PaginatedResponse
from nbos.schemas.projects import (
    ProjectCommentCreate,
    ProjectCommentRead,
    ProjectCommentUpdate,
    ProjectCreate,
    ProjectDetailRead,
    ProjectMemberAdd,
    ProjectMemberRead,
    ProjectMemberUpdate,
    ProjectMilestoneCreate,
    ProjectMilestoneRead,
    ProjectMilestoneUpdate,
    ProjectOverviewSummary,
    ProjectRead,
    ProjectTaskCreate,
    ProjectUpdate,
)
from nbos.schemas.tasks import TaskNotificationSyncResponse, TaskRead
from nbos.services.project_service import (
    add_project_comment,
    add_project_member,
    create_milestone,
    create_project,
    create_project_task,
    delete_milestone,
    delete_project,
    delete_project_comment,
    get_project_detail,
    get_project_overview,
    list_projects,
    remove_project_member,
    sync_project_deadline_notifications,
    update_milestone,
    update_project,
    update_project_comment,
    update_project_member,
)

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/projects",
    tags=["Projects"],
    dependencies=[Depends(require_module("projects"))],
)


@router.get("/summary", response_model=ProjectOverviewSummary)
async def project_overview_endpoint(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    priority: str | None = Query(default=None),
    owner_user_id: uuid.UUID | None = Query(default=None),
    member_user_id: uuid.UUID | None = Query(default=None),
    customer_id: uuid.UUID | None = Query(default=None),
    tenant: TenantContext = Depends(require_permission("projects.read")),
    session: AsyncSession = Depends(get_db_session),
) -> ProjectOverviewSummary:
    return await get_project_overview(
        session,
        tenant=tenant,
        date_from=date_from,
        date_to=date_to,
        priority=priority,
        owner_user_id=owner_user_id,
        member_user_id=member_user_id,
        customer_id=customer_id,
    )


@router.post(
    "/notifications/sync-deadlines",
    response_model=TaskNotificationSyncResponse,
)
async def sync_project_deadlines_endpoint(
    tenant: TenantContext = Depends(require_permission("projects.write")),
    session: AsyncSession = Depends(get_db_session),
) -> TaskNotificationSyncResponse:
    return await sync_project_deadline_notifications(session, tenant=tenant)


@router.get("", response_model=PaginatedResponse[ProjectRead])
async def list_projects_endpoint(
    status_filter: str | None = Query(default=None, alias="status"),
    priority: str | None = Query(default=None),
    owner_user_id: uuid.UUID | None = Query(default=None),
    member_user_id: uuid.UUID | None = Query(default=None),
    customer_id: uuid.UUID | None = Query(default=None),
    erp_sale_id: uuid.UUID | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    my_only: bool = Query(default=False),
    delayed_only: bool = Query(default=False),
    search: str | None = Query(default=None),
    sort_by: str = Query(
        default="created_at",
        pattern=r"^(created_at|updated_at|target_end_date|priority|name|status)$",
    ),
    sort_dir: str = Query(default="desc", pattern=r"^(asc|desc)$"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("projects.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[ProjectRead]:
    rows, total = await list_projects(
        session,
        tenant=tenant,
        status=status_filter,
        priority=priority,
        owner_user_id=owner_user_id,
        member_user_id=member_user_id,
        customer_id=customer_id,
        erp_sale_id=erp_sale_id,
        date_from=date_from,
        date_to=date_to,
        my_only=my_only,
        delayed_only=delayed_only,
        search=search,
        sort_by=sort_by,
        sort_dir=sort_dir,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=rows, total=total, limit=limit, offset=offset)


@router.post("", response_model=ProjectDetailRead, status_code=status.HTTP_201_CREATED)
async def create_project_endpoint(
    payload: ProjectCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("projects.write")),
    session: AsyncSession = Depends(get_db_session),
) -> ProjectDetailRead:
    return await create_project(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/{project_id}", response_model=ProjectDetailRead)
async def get_project_endpoint(
    project_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("projects.read")),
    session: AsyncSession = Depends(get_db_session),
) -> ProjectDetailRead:
    return await get_project_detail(session, tenant=tenant, project_id=project_id)


@router.patch("/{project_id}", response_model=ProjectDetailRead)
async def update_project_endpoint(
    project_id: uuid.UUID,
    payload: ProjectUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("projects.write")),
    session: AsyncSession = Depends(get_db_session),
) -> ProjectDetailRead:
    return await update_project(
        session,
        tenant=tenant,
        project_id=project_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project_endpoint(
    project_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("projects.delete")),
    session: AsyncSession = Depends(get_db_session),
) -> Response:
    await delete_project(
        session,
        tenant=tenant,
        project_id=project_id,
        ip_address=get_client_ip(request),
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{project_id}/members",
    response_model=ProjectMemberRead,
    status_code=status.HTTP_201_CREATED,
)
async def add_project_member_endpoint(
    project_id: uuid.UUID,
    payload: ProjectMemberAdd,
    request: Request,
    tenant: TenantContext = Depends(require_permission("projects.manage")),
    session: AsyncSession = Depends(get_db_session),
) -> ProjectMemberRead:
    return await add_project_member(
        session,
        tenant=tenant,
        project_id=project_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.patch(
    "/{project_id}/members/{user_id}",
    response_model=ProjectMemberRead,
)
async def update_project_member_endpoint(
    project_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: ProjectMemberUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("projects.manage")),
    session: AsyncSession = Depends(get_db_session),
) -> ProjectMemberRead:
    return await update_project_member(
        session,
        tenant=tenant,
        project_id=project_id,
        user_id=user_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.delete(
    "/{project_id}/members/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_project_member_endpoint(
    project_id: uuid.UUID,
    user_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("projects.manage")),
    session: AsyncSession = Depends(get_db_session),
) -> Response:
    await remove_project_member(
        session,
        tenant=tenant,
        project_id=project_id,
        user_id=user_id,
        ip_address=get_client_ip(request),
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{project_id}/milestones",
    response_model=ProjectMilestoneRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_milestone_endpoint(
    project_id: uuid.UUID,
    payload: ProjectMilestoneCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("projects.write")),
    session: AsyncSession = Depends(get_db_session),
) -> ProjectMilestoneRead:
    return await create_milestone(
        session,
        tenant=tenant,
        project_id=project_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.patch(
    "/{project_id}/milestones/{milestone_id}",
    response_model=ProjectMilestoneRead,
)
async def update_milestone_endpoint(
    project_id: uuid.UUID,
    milestone_id: uuid.UUID,
    payload: ProjectMilestoneUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("projects.write")),
    session: AsyncSession = Depends(get_db_session),
) -> ProjectMilestoneRead:
    return await update_milestone(
        session,
        tenant=tenant,
        project_id=project_id,
        milestone_id=milestone_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.delete(
    "/{project_id}/milestones/{milestone_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_milestone_endpoint(
    project_id: uuid.UUID,
    milestone_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("projects.write")),
    session: AsyncSession = Depends(get_db_session),
) -> Response:
    await delete_milestone(
        session,
        tenant=tenant,
        project_id=project_id,
        milestone_id=milestone_id,
        ip_address=get_client_ip(request),
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{project_id}/tasks",
    response_model=TaskRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_module("tasks"))],
)
async def create_project_task_endpoint(
    project_id: uuid.UUID,
    payload: ProjectTaskCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("projects.write")),
    session: AsyncSession = Depends(get_db_session),
) -> TaskRead:
    return await create_project_task(
        session,
        tenant=tenant,
        project_id=project_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.post(
    "/{project_id}/comments",
    response_model=ProjectCommentRead,
    status_code=status.HTTP_201_CREATED,
)
async def add_project_comment_endpoint(
    project_id: uuid.UUID,
    payload: ProjectCommentCreate,
    tenant: TenantContext = Depends(require_permission("projects.read")),
    session: AsyncSession = Depends(get_db_session),
) -> ProjectCommentRead:
    return await add_project_comment(
        session, tenant=tenant, project_id=project_id, payload=payload
    )


@router.patch(
    "/{project_id}/comments/{comment_id}",
    response_model=ProjectCommentRead,
)
async def update_project_comment_endpoint(
    project_id: uuid.UUID,
    comment_id: uuid.UUID,
    payload: ProjectCommentUpdate,
    tenant: TenantContext = Depends(require_permission("projects.read")),
    session: AsyncSession = Depends(get_db_session),
) -> ProjectCommentRead:
    return await update_project_comment(
        session,
        tenant=tenant,
        project_id=project_id,
        comment_id=comment_id,
        payload=payload,
    )


@router.delete(
    "/{project_id}/comments/{comment_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_project_comment_endpoint(
    project_id: uuid.UUID,
    comment_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("projects.read")),
    session: AsyncSession = Depends(get_db_session),
) -> Response:
    await delete_project_comment(
        session,
        tenant=tenant,
        project_id=project_id,
        comment_id=comment_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
