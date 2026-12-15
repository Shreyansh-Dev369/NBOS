"""Project Management REST API router linked to Shared Tasks."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, require_module, require_permission
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.common import PaginatedResponse
from nbos.schemas.projects import (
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
from nbos.schemas.tasks import TaskRead
from nbos.services.project_service import (
    add_project_comment,
    add_project_member,
    create_milestone,
    create_project,
    create_project_task,
    get_project_detail,
    list_projects,
    update_milestone,
    update_project,
)

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/projects",
    tags=["Projects"],
    dependencies=[Depends(require_module("projects"))],
)


@router.get("", response_model=PaginatedResponse[ProjectRead])
async def list_projects_endpoint(
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("projects.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[ProjectRead]:
    rows, total = await list_projects(
        session,
        tenant=tenant,
        status=status_filter,
        search=search,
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
    tenant: TenantContext = Depends(require_permission("projects.write")),
    session: AsyncSession = Depends(get_db_session),
) -> ProjectMilestoneRead:
    return await update_milestone(
        session,
        tenant=tenant,
        project_id=project_id,
        milestone_id=milestone_id,
        payload=payload,
    )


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
