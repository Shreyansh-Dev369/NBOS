"""Inventory API router."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, require_module_and_permission
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.inventory import (
    InventoryItemHealthRead,
    InventoryMovementCreate,
    InventoryMovementV2Read,
    InventoryProductPolicyUpdate,
    InventoryReconciliationCreate,
    InventoryReconciliationRead,
    InventoryReservationCreate,
    InventoryReservationRead,
    InventorySummaryRead,
)
from nbos.services.inventory_service import (
    apply_stock_movement,
    create_reconciliation,
    create_reservation,
    get_inventory_items_health,
    get_inventory_summary,
    list_inventory_movements,
    list_reconciliations,
    list_reservations,
    post_reconciliation,
    release_reservation,
    update_product_inventory_policy,
)

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/inventory",
    tags=["Inventory"],
)


@router.get("/summary", response_model=InventorySummaryRead)
async def inventory_summary_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("inventory", "inventory.read")),
    session: AsyncSession = Depends(get_db_session),
) -> InventorySummaryRead:
    return await get_inventory_summary(session, tenant=tenant)


@router.get("/items", response_model=list[InventoryItemHealthRead])
async def inventory_items_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("inventory", "inventory.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[InventoryItemHealthRead]:
    return await get_inventory_items_health(session, tenant=tenant)


@router.patch("/items/{product_id}/policy", response_model=dict[str, object])
async def update_policy_endpoint(
    product_id: uuid.UUID,
    payload: InventoryProductPolicyUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("inventory", "inventory.write")),
    session: AsyncSession = Depends(get_db_session),
) -> dict[str, object]:
    p = await update_product_inventory_policy(
        session,
        tenant=tenant,
        product_id=product_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return {
        "id": str(p.id),
        "sku": p.sku,
        "min_stock_level": str(p.min_stock_level),
        "reorder_point": str(p.reorder_point),
        "allow_negative_stock": p.allow_negative_stock,
    }


@router.get("/movements", response_model=list[InventoryMovementV2Read])
async def list_movements_endpoint(
    limit: int = Query(default=100, ge=1, le=500),
    tenant: TenantContext = Depends(require_module_and_permission("inventory", "inventory.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[InventoryMovementV2Read]:
    return await list_inventory_movements(session, tenant=tenant, limit=limit)


@router.post("/movements", response_model=dict[str, object], status_code=status.HTTP_201_CREATED)
async def create_movement_endpoint(
    payload: InventoryMovementCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("inventory", "inventory.write")),
    session: AsyncSession = Depends(get_db_session),
) -> dict[str, object]:
    mv = await apply_stock_movement(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
    return {
        "id": str(mv.id),
        "movement_type": mv.movement_type,
        "quantity_delta": str(mv.quantity_delta),
        "balance_after": str(mv.balance_after) if mv.balance_after is not None else None,
        "stock_bucket": mv.stock_bucket,
    }


@router.get("/reservations", response_model=list[InventoryReservationRead])
async def list_reservations_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("inventory", "inventory.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[InventoryReservationRead]:
    return await list_reservations(session, tenant=tenant)


@router.post(
    "/reservations",
    response_model=InventoryReservationRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_reservation_endpoint(
    payload: InventoryReservationCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("inventory", "inventory.write")),
    session: AsyncSession = Depends(get_db_session),
) -> InventoryReservationRead:
    return await create_reservation(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.post(
    "/reservations/{reservation_id}/release", response_model=InventoryReservationRead
)
async def release_reservation_endpoint(
    reservation_id: uuid.UUID,
    request: Request,
    fulfill: bool = Query(default=False),
    tenant: TenantContext = Depends(require_module_and_permission("inventory", "inventory.write")),
    session: AsyncSession = Depends(get_db_session),
) -> InventoryReservationRead:
    return await release_reservation(
        session,
        tenant=tenant,
        reservation_id=reservation_id,
        fulfill=fulfill,
        ip_address=get_client_ip(request),
    )


@router.get("/reconciliations", response_model=list[InventoryReconciliationRead])
async def list_reconciliations_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("inventory", "inventory.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[InventoryReconciliationRead]:
    return await list_reconciliations(session, tenant=tenant)


@router.post(
    "/reconciliations",
    response_model=InventoryReconciliationRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_reconciliation_endpoint(
    payload: InventoryReconciliationCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("inventory", "inventory.write")),
    session: AsyncSession = Depends(get_db_session),
) -> InventoryReconciliationRead:
    return await create_reconciliation(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.post(
    "/reconciliations/{reconciliation_id}/post", response_model=InventoryReconciliationRead
)
async def post_reconciliation_endpoint(
    reconciliation_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("inventory", "inventory.write")),
    session: AsyncSession = Depends(get_db_session),
) -> InventoryReconciliationRead:
    return await post_reconciliation(
        session,
        tenant=tenant,
        reconciliation_id=reconciliation_id,
        ip_address=get_client_ip(request),
    )
