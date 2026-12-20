"""Supply Chain operational visibility API router."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, require_module_and_permission
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.procurement import (
    SupplyChainExceptionCreate,
    SupplyChainExceptionRead,
    SupplyChainExceptionResolve,
    SupplyChainOverviewRead,
    SupplyChainShipmentCreate,
    SupplyChainShipmentRead,
    SupplyChainShipmentUpdate,
)
from nbos.services.procurement_service import (
    create_exception,
    create_shipment,
    get_supply_chain_overview,
    list_exceptions,
    list_shipments,
    resolve_exception,
    update_shipment,
)

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/supply-chain",
    tags=["Supply Chain"],
)


@router.get("/overview", response_model=SupplyChainOverviewRead)
async def supply_chain_overview_endpoint(
    tenant: TenantContext = Depends(
        require_module_and_permission("supply_chain", "supply_chain.read")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> SupplyChainOverviewRead:
    return await get_supply_chain_overview(session, tenant=tenant)


@router.get("/shipments", response_model=list[SupplyChainShipmentRead])
async def list_shipments_endpoint(
    tenant: TenantContext = Depends(
        require_module_and_permission("supply_chain", "supply_chain.read")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> list[SupplyChainShipmentRead]:
    return await list_shipments(session, tenant=tenant)


@router.post(
    "/shipments",
    response_model=SupplyChainShipmentRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_shipment_endpoint(
    payload: SupplyChainShipmentCreate,
    request: Request,
    tenant: TenantContext = Depends(
        require_module_and_permission("supply_chain", "supply_chain.write")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> SupplyChainShipmentRead:
    return await create_shipment(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.patch("/shipments/{shipment_id}", response_model=SupplyChainShipmentRead)
async def update_shipment_endpoint(
    shipment_id: uuid.UUID,
    payload: SupplyChainShipmentUpdate,
    request: Request,
    tenant: TenantContext = Depends(
        require_module_and_permission("supply_chain", "supply_chain.write")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> SupplyChainShipmentRead:
    return await update_shipment(
        session,
        tenant=tenant,
        shipment_id=shipment_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.get("/exceptions", response_model=list[SupplyChainExceptionRead])
async def list_exceptions_endpoint(
    tenant: TenantContext = Depends(
        require_module_and_permission("supply_chain", "supply_chain.read")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> list[SupplyChainExceptionRead]:
    return await list_exceptions(session, tenant=tenant)


@router.post(
    "/exceptions",
    response_model=SupplyChainExceptionRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_exception_endpoint(
    payload: SupplyChainExceptionCreate,
    request: Request,
    tenant: TenantContext = Depends(
        require_module_and_permission("supply_chain", "supply_chain.write")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> SupplyChainExceptionRead:
    return await create_exception(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.post("/exceptions/{exception_id}/resolve", response_model=SupplyChainExceptionRead)
async def resolve_exception_endpoint(
    exception_id: uuid.UUID,
    payload: SupplyChainExceptionResolve,
    request: Request,
    tenant: TenantContext = Depends(
        require_module_and_permission("supply_chain", "supply_chain.write")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> SupplyChainExceptionRead:
    return await resolve_exception(
        session,
        tenant=tenant,
        exception_id=exception_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
