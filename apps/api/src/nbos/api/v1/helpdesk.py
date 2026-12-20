"""Helpdesk & Customer Support API router with internal-note isolation."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, File, Form, Query, Request, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, require_module_and_permission
from nbos.core.config import Settings, get_settings
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.marketing_helpdesk import (
    HelpdeskAttachmentRead,
    HelpdeskCommentCreate,
    HelpdeskCommentRead,
    HelpdeskEscalationCreate,
    HelpdeskEscalationRead,
    HelpdeskSLACreate,
    HelpdeskSLARead,
    HelpdeskSummaryRead,
    HelpdeskTicketCreate,
    HelpdeskTicketDetailRead,
    HelpdeskTicketRead,
    HelpdeskTicketUpdate,
)
from nbos.services.marketing_helpdesk_service import (
    add_ticket_comment,
    create_escalation_rule,
    create_sla_policy,
    create_ticket,
    download_ticket_attachment,
    get_helpdesk_summary,
    get_ticket_detail,
    list_escalation_rules,
    list_sla_policies,
    list_tickets,
    update_ticket,
    upload_ticket_attachment,
)

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/helpdesk",
    tags=["Helpdesk"],
)


@router.get("/summary", response_model=HelpdeskSummaryRead)
async def helpdesk_summary_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("helpdesk", "helpdesk.read")),
    session: AsyncSession = Depends(get_db_session),
) -> HelpdeskSummaryRead:
    return await get_helpdesk_summary(session, tenant=tenant)


@router.get("/sla-policies", response_model=list[HelpdeskSLARead])
async def list_sla_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("helpdesk", "helpdesk.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[HelpdeskSLARead]:
    rows = await list_sla_policies(session, tenant=tenant)
    return [HelpdeskSLARead.model_validate(r, from_attributes=True) for r in rows]


@router.post("/sla-policies", response_model=HelpdeskSLARead, status_code=status.HTTP_201_CREATED)
async def create_sla_endpoint(
    payload: HelpdeskSLACreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("helpdesk", "helpdesk.manage")),
    session: AsyncSession = Depends(get_db_session),
) -> HelpdeskSLARead:
    pol = await create_sla_policy(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
    return HelpdeskSLARead.model_validate(pol, from_attributes=True)


@router.get("/escalation-rules", response_model=list[HelpdeskEscalationRead])
async def list_esc_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("helpdesk", "helpdesk.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[HelpdeskEscalationRead]:
    rows = await list_escalation_rules(session, tenant=tenant)
    return [HelpdeskEscalationRead.model_validate(r, from_attributes=True) for r in rows]


@router.post(
    "/escalation-rules",
    response_model=HelpdeskEscalationRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_esc_endpoint(
    payload: HelpdeskEscalationCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("helpdesk", "helpdesk.manage")),
    session: AsyncSession = Depends(get_db_session),
) -> HelpdeskEscalationRead:
    rule = await create_escalation_rule(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
    return HelpdeskEscalationRead.model_validate(rule, from_attributes=True)


@router.get("/tickets", response_model=list[HelpdeskTicketRead])
async def list_tickets_endpoint(
    status_filter: str | None = Query(default=None, alias="status"),
    tenant: TenantContext = Depends(require_module_and_permission("helpdesk", "helpdesk.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[HelpdeskTicketRead]:
    return await list_tickets(session, tenant=tenant, status_filter=status_filter)


@router.post(
    "/tickets", response_model=HelpdeskTicketRead, status_code=status.HTTP_201_CREATED
)
async def create_ticket_endpoint(
    payload: HelpdeskTicketCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("helpdesk", "helpdesk.write")),
    session: AsyncSession = Depends(get_db_session),
) -> HelpdeskTicketRead:
    return await create_ticket(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/tickets/{ticket_id}", response_model=HelpdeskTicketDetailRead)
async def get_ticket_endpoint(
    ticket_id: uuid.UUID,
    tenant: TenantContext = Depends(require_module_and_permission("helpdesk", "helpdesk.read")),
    session: AsyncSession = Depends(get_db_session),
) -> HelpdeskTicketDetailRead:
    return await get_ticket_detail(session, tenant=tenant, ticket_id=ticket_id)


@router.get("/tickets/{ticket_id}/customer-view", response_model=HelpdeskTicketDetailRead)
async def get_ticket_customer_view_endpoint(
    ticket_id: uuid.UUID,
    tenant: TenantContext = Depends(require_module_and_permission("helpdesk", "helpdesk.read")),
    session: AsyncSession = Depends(get_db_session),
) -> HelpdeskTicketDetailRead:
    # Always strips internal notes and internal attachments regardless of caller role!
    return await get_ticket_detail(
        session, tenant=tenant, ticket_id=ticket_id, customer_view_only=True
    )


@router.patch("/tickets/{ticket_id}", response_model=HelpdeskTicketRead)
async def update_ticket_endpoint(
    ticket_id: uuid.UUID,
    payload: HelpdeskTicketUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("helpdesk", "helpdesk.write")),
    session: AsyncSession = Depends(get_db_session),
) -> HelpdeskTicketRead:
    return await update_ticket(
        session,
        tenant=tenant,
        ticket_id=ticket_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.post(
    "/tickets/{ticket_id}/comments",
    response_model=HelpdeskCommentRead,
    status_code=status.HTTP_201_CREATED,
)
async def add_comment_endpoint(
    ticket_id: uuid.UUID,
    payload: HelpdeskCommentCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("helpdesk", "helpdesk.write")),
    session: AsyncSession = Depends(get_db_session),
) -> HelpdeskCommentRead:
    return await add_ticket_comment(
        session,
        tenant=tenant,
        ticket_id=ticket_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.post(
    "/tickets/{ticket_id}/attachments",
    response_model=HelpdeskAttachmentRead,
    status_code=status.HTTP_201_CREATED,
)
async def upload_attachment_endpoint(
    ticket_id: uuid.UUID,
    request: Request,
    file: UploadFile = File(...),
    is_internal: bool = Form(default=False),
    tenant: TenantContext = Depends(require_module_and_permission("helpdesk", "helpdesk.write")),
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> HelpdeskAttachmentRead:
    data = await file.read()
    return await upload_ticket_attachment(
        session,
        settings=settings,
        tenant=tenant,
        ticket_id=ticket_id,
        is_internal=is_internal,
        filename=file.filename or "attachment.txt",
        content_type=file.content_type,
        payload=data,
        ip_address=get_client_ip(request),
    )


@router.get("/attachments/{attachment_id}/download")
async def download_attachment_endpoint(
    attachment_id: uuid.UUID,
    tenant: TenantContext = Depends(require_module_and_permission("helpdesk", "helpdesk.read")),
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> Response:
    att, data = await download_ticket_attachment(
        session, settings=settings, tenant=tenant, attachment_id=attachment_id
    )
    return Response(
        content=data,
        media_type=att.mime_type,
        headers={
            "Content-Disposition": f'attachment; filename="{att.filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )
