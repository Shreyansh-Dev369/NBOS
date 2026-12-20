"""Multi-warehouse API router: sites, zones, bins, stock levels, and transfer lifecycle."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, require_module_and_permission
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.inventory import (
    WarehouseCreate,
    WarehouseLocationCreate,
    WarehouseLocationRead,
    WarehouseRead,
    WarehouseStockLevelRead,
    WarehouseTransferCreate,
    WarehouseTransferRead,
    WarehouseTransferReceiveRequest,
    WarehouseZoneCreate,
    WarehouseZoneRead,
)
from nbos.services.inventory_service import (
    approve_transfer,
    complete_transfer,
    create_transfer,
    create_warehouse,
    create_warehouse_location,
    create_warehouse_zone,
    dispatch_transfer,
    list_transfers,
    list_warehouse_locations,
    list_warehouse_stock_levels,
    list_warehouse_zones,
    list_warehouses,
    receive_transfer,
)

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/warehouses",
    tags=["Warehouse"],
)


@router.get("", response_model=list[WarehouseRead])
async def list_warehouses_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("warehouse", "warehouse.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[WarehouseRead]:
    rows = await list_warehouses(session, tenant=tenant)
    return [WarehouseRead.model_validate(r, from_attributes=True) for r in rows]


@router.post("", response_model=WarehouseRead, status_code=status.HTTP_201_CREATED)
async def create_warehouse_endpoint(
    payload: WarehouseCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("warehouse", "warehouse.write")),
    session: AsyncSession = Depends(get_db_session),
) -> WarehouseRead:
    w = await create_warehouse(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
    return WarehouseRead.model_validate(w, from_attributes=True)


@router.get("/{warehouse_id}/zones", response_model=list[WarehouseZoneRead])
async def list_zones_endpoint(
    warehouse_id: uuid.UUID,
    tenant: TenantContext = Depends(require_module_and_permission("warehouse", "warehouse.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[WarehouseZoneRead]:
    rows = await list_warehouse_zones(session, tenant=tenant, warehouse_id=warehouse_id)
    return [WarehouseZoneRead.model_validate(r, from_attributes=True) for r in rows]


@router.post(
    "/{warehouse_id}/zones",
    response_model=WarehouseZoneRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_zone_endpoint(
    warehouse_id: uuid.UUID,
    payload: WarehouseZoneCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("warehouse", "warehouse.write")),
    session: AsyncSession = Depends(get_db_session),
) -> WarehouseZoneRead:
    z = await create_warehouse_zone(
        session,
        tenant=tenant,
        warehouse_id=warehouse_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return WarehouseZoneRead.model_validate(z, from_attributes=True)


@router.get("/{warehouse_id}/locations", response_model=list[WarehouseLocationRead])
async def list_locations_endpoint(
    warehouse_id: uuid.UUID,
    tenant: TenantContext = Depends(require_module_and_permission("warehouse", "warehouse.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[WarehouseLocationRead]:
    rows = await list_warehouse_locations(session, tenant=tenant, warehouse_id=warehouse_id)
    return [WarehouseLocationRead.model_validate(r, from_attributes=True) for r in rows]


@router.post(
    "/{warehouse_id}/locations",
    response_model=WarehouseLocationRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_location_endpoint(
    warehouse_id: uuid.UUID,
    payload: WarehouseLocationCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("warehouse", "warehouse.write")),
    session: AsyncSession = Depends(get_db_session),
) -> WarehouseLocationRead:
    loc = await create_warehouse_location(
        session,
        tenant=tenant,
        warehouse_id=warehouse_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return WarehouseLocationRead.model_validate(loc, from_attributes=True)


@router.get("/stock-levels", response_model=list[WarehouseStockLevelRead])
async def stock_levels_endpoint(
    warehouse_id: uuid.UUID | None = Query(default=None),
    tenant: TenantContext = Depends(require_module_and_permission("warehouse", "warehouse.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[WarehouseStockLevelRead]:
    return await list_warehouse_stock_levels(session, tenant=tenant, warehouse_id=warehouse_id)


@router.get("/transfers", response_model=list[WarehouseTransferRead])
async def list_transfers_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("warehouse", "warehouse.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[WarehouseTransferRead]:
    return await list_transfers(session, tenant=tenant)


@router.post(
    "/transfers", response_model=WarehouseTransferRead, status_code=status.HTTP_201_CREATED
)
async def create_transfer_endpoint(
    payload: WarehouseTransferCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("warehouse", "warehouse.write")),
    session: AsyncSession = Depends(get_db_session),
) -> WarehouseTransferRead:
    return await create_transfer(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.post("/transfers/{transfer_id}/approve", response_model=WarehouseTransferRead)
async def approve_transfer_endpoint(
    transfer_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(
        require_module_and_permission("warehouse", "warehouse.approve")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> WarehouseTransferRead:
    return await approve_transfer(
        session, tenant=tenant, transfer_id=transfer_id, ip_address=get_client_ip(request)
    )


@router.post("/transfers/{transfer_id}/dispatch", response_model=WarehouseTransferRead)
async def dispatch_transfer_endpoint(
    transfer_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("warehouse", "warehouse.write")),
    session: AsyncSession = Depends(get_db_session),
) -> WarehouseTransferRead:
    return await dispatch_transfer(
        session, tenant=tenant, transfer_id=transfer_id, ip_address=get_client_ip(request)
    )


@router.post("/transfers/{transfer_id}/receive", response_model=WarehouseTransferRead)
async def receive_transfer_endpoint(
    transfer_id: uuid.UUID,
    payload: WarehouseTransferReceiveRequest,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("warehouse", "warehouse.write")),
    session: AsyncSession = Depends(get_db_session),
) -> WarehouseTransferRead:
    return await receive_transfer(
        session,
        tenant=tenant,
        transfer_id=transfer_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.post("/transfers/{transfer_id}/complete", response_model=WarehouseTransferRead)
async def complete_transfer_endpoint(
    transfer_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(
        require_module_and_permission("warehouse", "warehouse.approve")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> WarehouseTransferRead:
    return await complete_transfer(
        session, tenant=tenant, transfer_id=transfer_id, ip_address=get_client_ip(request)
    )
