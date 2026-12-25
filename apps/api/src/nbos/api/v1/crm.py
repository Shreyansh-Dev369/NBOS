"""CRM REST API router integrated with ERP Core customers and Shared Tasks."""

from __future__ import annotations

import uuid
from datetime import date

from fastapi import APIRouter, Body, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, require_module, require_permission
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.common import PaginatedResponse
from nbos.schemas.crm import (
    CRMActivityFeedRead,
    CRMAnalyticsSummary,
    CRMCompanyCreate,
    CRMCompanyDetailRead,
    CRMCompanyRead,
    CRMCompanyUpdate,
    CRMContactCreate,
    CRMContactDetailRead,
    CRMContactRead,
    CRMContactUpdate,
    CRMDealCreate,
    CRMDealCreateProjectRequest,
    CRMDealDetailRead,
    CRMDealLinkedReservationRead,
    CRMDealRead,
    CRMDealUpdate,
    CRMEntityType,
    CRMFollowUpTaskCreate,
    CRMInteractionCreate,
    CRMInteractionRead,
    CRMLeadConversionResponse,
    CRMLeadConvertRequest,
    CRMLeadCreate,
    CRMLeadDetailRead,
    CRMLeadRead,
    CRMLeadUpdate,
    CRMPipelineRead,
    normalize_crm_entity_type,
)
from nbos.schemas.projects import ProjectDetailRead
from nbos.schemas.tasks import TaskRead
from nbos.services.crm_service import (
    add_interaction,
    convert_lead,
    create_company,
    create_contact,
    create_crm_followup_task,
    create_deal,
    create_lead,
    create_project_from_deal,
    delete_company,
    delete_contact,
    delete_deal,
    delete_lead,
    get_company_detail,
    get_contact_detail,
    get_crm_analytics,
    get_deal_detail,
    get_default_pipeline,
    get_lead_detail,
    list_companies,
    list_contacts,
    list_crm_activities,
    list_deals,
    list_leads,
    release_deal_stock,
    reserve_deal_stock,
    update_company,
    update_contact,
    update_deal,
    update_lead,
)

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/crm",
    tags=["CRM"],
    dependencies=[Depends(require_module("crm"))],
)


@router.get("/pipeline", response_model=CRMPipelineRead)
async def get_pipeline_endpoint(
    tenant: TenantContext = Depends(require_permission("crm.read")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMPipelineRead:
    return await get_default_pipeline(session, tenant=tenant)


@router.get("/analytics", response_model=CRMAnalyticsSummary)
async def crm_analytics_endpoint(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    tenant: TenantContext = Depends(require_permission("crm.read")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMAnalyticsSummary:
    return await get_crm_analytics(
        session, tenant=tenant, date_from=date_from, date_to=date_to
    )


@router.get("/activities", response_model=CRMActivityFeedRead)
async def crm_activities_endpoint(
    limit: int = Query(default=30, ge=1, le=100),
    tenant: TenantContext = Depends(require_permission("crm.read")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMActivityFeedRead:
    return await list_crm_activities(session, tenant=tenant, limit=limit)


@router.get("/companies", response_model=PaginatedResponse[CRMCompanyRead])
async def list_companies_endpoint(
    owner_user_id: uuid.UUID | None = Query(default=None),
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("crm.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[CRMCompanyRead]:
    rows, total = await list_companies(
        session,
        tenant=tenant,
        owner_user_id=owner_user_id,
        search=search,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=rows, total=total, limit=limit, offset=offset)


@router.post("/companies", response_model=CRMCompanyRead, status_code=status.HTTP_201_CREATED)
async def create_company_endpoint(
    payload: CRMCompanyCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMCompanyRead:
    return await create_company(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/companies/{company_id}", response_model=CRMCompanyDetailRead)
async def get_company_endpoint(
    company_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("crm.read")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMCompanyDetailRead:
    return await get_company_detail(session, tenant=tenant, company_id=company_id)


@router.patch("/companies/{company_id}", response_model=CRMCompanyRead)
async def update_company_endpoint(
    company_id: uuid.UUID,
    payload: CRMCompanyUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMCompanyRead:
    return await update_company(
        session,
        tenant=tenant,
        company_id=company_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.delete("/companies/{company_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_company_endpoint(
    company_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.delete")),
    session: AsyncSession = Depends(get_db_session),
) -> Response:
    await delete_company(
        session,
        tenant=tenant,
        company_id=company_id,
        ip_address=get_client_ip(request),
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/contacts", response_model=PaginatedResponse[CRMContactRead])
async def list_contacts_endpoint(
    company_id: uuid.UUID | None = Query(default=None),
    owner_user_id: uuid.UUID | None = Query(default=None),
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("crm.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[CRMContactRead]:
    rows, total = await list_contacts(
        session,
        tenant=tenant,
        company_id=company_id,
        owner_user_id=owner_user_id,
        search=search,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=rows, total=total, limit=limit, offset=offset)


@router.post("/contacts", response_model=CRMContactRead, status_code=status.HTTP_201_CREATED)
async def create_contact_endpoint(
    payload: CRMContactCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMContactRead:
    return await create_contact(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/contacts/{contact_id}", response_model=CRMContactDetailRead)
async def get_contact_endpoint(
    contact_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("crm.read")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMContactDetailRead:
    return await get_contact_detail(session, tenant=tenant, contact_id=contact_id)


@router.patch("/contacts/{contact_id}", response_model=CRMContactRead)
async def update_contact_endpoint(
    contact_id: uuid.UUID,
    payload: CRMContactUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMContactRead:
    return await update_contact(
        session,
        tenant=tenant,
        contact_id=contact_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.delete("/contacts/{contact_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_contact_endpoint(
    contact_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.delete")),
    session: AsyncSession = Depends(get_db_session),
) -> Response:
    await delete_contact(
        session,
        tenant=tenant,
        contact_id=contact_id,
        ip_address=get_client_ip(request),
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/leads", response_model=PaginatedResponse[CRMLeadRead])
async def list_leads_endpoint(
    status_filter: str | None = Query(default=None, alias="status"),
    source: str | None = Query(default=None),
    owner_user_id: uuid.UUID | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    include_archived: bool = Query(default=False),
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("crm.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[CRMLeadRead]:
    rows, total = await list_leads(
        session,
        tenant=tenant,
        status=status_filter,
        source=source,
        owner_user_id=owner_user_id,
        date_from=date_from,
        date_to=date_to,
        include_archived=include_archived,
        search=search,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=rows, total=total, limit=limit, offset=offset)


@router.post("/leads", response_model=CRMLeadRead, status_code=status.HTTP_201_CREATED)
async def create_lead_endpoint(
    payload: CRMLeadCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMLeadRead:
    return await create_lead(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/leads/{lead_id}", response_model=CRMLeadDetailRead)
async def get_lead_endpoint(
    lead_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("crm.read")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMLeadDetailRead:
    return await get_lead_detail(session, tenant=tenant, lead_id=lead_id)


@router.patch("/leads/{lead_id}", response_model=CRMLeadRead)
async def update_lead_endpoint(
    lead_id: uuid.UUID,
    payload: CRMLeadUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMLeadRead:
    return await update_lead(
        session,
        tenant=tenant,
        lead_id=lead_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.delete("/leads/{lead_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_lead_endpoint(
    lead_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.delete")),
    session: AsyncSession = Depends(get_db_session),
) -> Response:
    await delete_lead(
        session,
        tenant=tenant,
        lead_id=lead_id,
        ip_address=get_client_ip(request),
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/leads/{lead_id}/convert",
    response_model=CRMLeadConversionResponse,
    dependencies=[Depends(require_module("erp_core"))],
)
async def convert_lead_endpoint(
    lead_id: uuid.UUID,
    request: Request,
    payload: CRMLeadConvertRequest | None = Body(default=None),
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMLeadConversionResponse:
    return await convert_lead(
        session,
        tenant=tenant,
        lead_id=lead_id,
        ip_address=get_client_ip(request),
        payload=payload,
    )


@router.get("/deals", response_model=PaginatedResponse[CRMDealRead])
async def list_deals_endpoint(
    stage_id: uuid.UUID | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    owner_user_id: uuid.UUID | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("crm.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[CRMDealRead]:
    rows, total = await list_deals(
        session,
        tenant=tenant,
        stage_id=stage_id,
        status=status_filter,
        owner_user_id=owner_user_id,
        date_from=date_from,
        date_to=date_to,
        search=search,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=rows, total=total, limit=limit, offset=offset)


@router.post("/deals", response_model=CRMDealRead, status_code=status.HTTP_201_CREATED)
async def create_deal_endpoint(
    payload: CRMDealCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMDealRead:
    return await create_deal(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/deals/{deal_id}", response_model=CRMDealDetailRead)
async def get_deal_endpoint(
    deal_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("crm.read")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMDealDetailRead:
    return await get_deal_detail(session, tenant=tenant, deal_id=deal_id)


@router.patch("/deals/{deal_id}", response_model=CRMDealRead)
async def update_deal_endpoint(
    deal_id: uuid.UUID,
    payload: CRMDealUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMDealRead:
    return await update_deal(
        session,
        tenant=tenant,
        deal_id=deal_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.delete("/deals/{deal_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_deal_endpoint(
    deal_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.delete")),
    session: AsyncSession = Depends(get_db_session),
) -> Response:
    await delete_deal(
        session,
        tenant=tenant,
        deal_id=deal_id,
        ip_address=get_client_ip(request),
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/deals/{deal_id}/create-project",
    response_model=ProjectDetailRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_module("projects"))],
)
async def create_project_from_deal_endpoint(
    deal_id: uuid.UUID,
    request: Request,
    response: Response,
    payload: CRMDealCreateProjectRequest = Body(default_factory=CRMDealCreateProjectRequest),
    tenant: TenantContext = Depends(require_permission("projects.write")),
    session: AsyncSession = Depends(get_db_session),
) -> ProjectDetailRead:
    detail, created = await create_project_from_deal(
        session,
        tenant=tenant,
        deal_id=deal_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    if not created:
        response.status_code = status.HTTP_200_OK
    return detail


@router.post(
    "/deals/{deal_id}/reserve-stock",
    response_model=CRMDealLinkedReservationRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(require_module("inventory")),
        Depends(require_module("warehouse")),
        Depends(require_permission("inventory.write")),
    ],
)
async def reserve_deal_stock_endpoint(
    deal_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMDealLinkedReservationRead:
    return await reserve_deal_stock(
        session, tenant=tenant, deal_id=deal_id, ip_address=get_client_ip(request)
    )


@router.post(
    "/deals/{deal_id}/release-stock",
    response_model=CRMDealLinkedReservationRead,
    dependencies=[
        Depends(require_module("inventory")),
        Depends(require_permission("inventory.write")),
    ],
)
async def release_deal_stock_endpoint(
    deal_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMDealLinkedReservationRead:
    return await release_deal_stock(
        session, tenant=tenant, deal_id=deal_id, ip_address=get_client_ip(request)
    )


@router.post(
    "/{entity_type}/{entity_id}/interactions",
    response_model=CRMInteractionRead,
    status_code=status.HTTP_201_CREATED,
)
async def add_interaction_endpoint(
    entity_type: CRMEntityType,
    entity_id: uuid.UUID,
    payload: CRMInteractionCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> CRMInteractionRead:
    return await add_interaction(
        session,
        tenant=tenant,
        entity_type=normalize_crm_entity_type(entity_type),
        entity_id=entity_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.post(
    "/{entity_type}/{entity_id}/tasks",
    response_model=TaskRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(require_module("tasks")),
        Depends(require_permission("tasks.write")),
    ],
)
async def create_followup_task_endpoint(
    entity_type: CRMEntityType,
    entity_id: uuid.UUID,
    payload: CRMFollowUpTaskCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("crm.write")),
    session: AsyncSession = Depends(get_db_session),
) -> TaskRead:
    return await create_crm_followup_task(
        session,
        tenant=tenant,
        entity_type=normalize_crm_entity_type(entity_type),
        entity_id=entity_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
