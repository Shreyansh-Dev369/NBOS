"""Transaction-safe Inventory & Multi-Warehouse service with locking and transfer lifecycle."""

from __future__ import annotations

import secrets
import uuid
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.core.errors import AuthorizationError, ConflictError, NotFoundError, ValidationError
from nbos.db.models import (
    ERPInventoryMovement,
    ERPProduct,
    InventoryReconciliation,
    InventoryReconciliationItem,
    InventoryReservation,
    Warehouse,
    WarehouseLocation,
    WarehouseStockLevel,
    WarehouseTransfer,
    WarehouseTransferItem,
    WarehouseZone,
)
from nbos.db.repository import TenantContext
from nbos.schemas.inventory import (
    InventoryItemHealthRead,
    InventoryMovementCreate,
    InventoryMovementV2Read,
    InventoryProductPolicyUpdate,
    InventoryReconciliationCreate,
    InventoryReconciliationItemRead,
    InventoryReconciliationRead,
    InventoryReservationCreate,
    InventoryReservationRead,
    InventorySummaryRead,
    WarehouseCreate,
    WarehouseLocationCreate,
    WarehouseStockLevelRead,
    WarehouseTransferCreate,
    WarehouseTransferItemRead,
    WarehouseTransferRead,
    WarehouseTransferReceiveRequest,
    WarehouseZoneCreate,
)
from nbos.services._helpers import money, org_today, qty
from nbos.services.audit_service import record_audit_event
from nbos.services.erp_service import can_view_product_cost
from nbos.services.workflow_service import dispatch_workflow_event

ZERO_QTY = Decimal("0.000")


def _gen_ref(prefix: str) -> str:
    return f"{prefix}-{secrets.token_hex(3).upper()}"


async def _get_or_create_stock_level(
    session: AsyncSession,
    *,
    org_id: uuid.UUID,
    warehouse_id: uuid.UUID,
    product_id: uuid.UUID,
) -> WarehouseStockLevel:
    lvl = (
        await session.execute(
            select(WarehouseStockLevel)
            .where(
                WarehouseStockLevel.organization_id == org_id,
                WarehouseStockLevel.warehouse_id == warehouse_id,
                WarehouseStockLevel.product_id == product_id,
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if lvl is None:
        lvl = WarehouseStockLevel(
            organization_id=org_id,
            warehouse_id=warehouse_id,
            product_id=product_id,
        )
        session.add(lvl)
        await session.flush()
    return lvl


async def _get_default_warehouse(session: AsyncSession, *, org_id: uuid.UUID) -> Warehouse | None:
    wh = (
        await session.execute(
            select(Warehouse)
            .where(Warehouse.organization_id == org_id, Warehouse.is_active.is_(True))
            .order_by(Warehouse.is_default.desc(), Warehouse.created_at.asc())
            .limit(1)
        )
    ).scalar_one_or_none()
    return wh


async def apply_stock_movement(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: InventoryMovementCreate,
    ip_address: str,
    source_module: str = "inventory",
    commit: bool = True,
) -> ERPInventoryMovement:
    """Apply an atomic, locked, idempotent stock movement updating product & warehouse balances."""
    org_id = tenant.organization_id
    if payload.idempotency_key:
        existing = (
            await session.execute(
                select(ERPInventoryMovement).where(
                    ERPInventoryMovement.organization_id == org_id,
                    ERPInventoryMovement.idempotency_key == payload.idempotency_key.strip(),
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            return existing

    delta = qty(payload.quantity_delta)
    if delta == ZERO_QTY:
        raise ValidationError("Stock movement quantity_delta cannot be zero.")

    prod = (
        await session.execute(
            select(ERPProduct)
            .where(ERPProduct.id == payload.product_id, ERPProduct.organization_id == org_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if prod is None:
        raise NotFoundError("Product was not found in this organization.")

    wh: Warehouse | None = None
    if payload.warehouse_id is not None:
        wh = (
            await session.execute(
                select(Warehouse).where(
                    Warehouse.id == payload.warehouse_id, Warehouse.organization_id == org_id
                )
            )
        ).scalar_one_or_none()
        if wh is None:
            raise ValidationError("Warehouse does not belong to this organization.")
    else:
        wh = await _get_default_warehouse(session, org_id=org_id)

    if payload.location_id is not None:
        loc_stmt = select(WarehouseLocation.id).where(
            WarehouseLocation.id == payload.location_id,
            WarehouseLocation.organization_id == org_id,
        )
        if wh is not None:
            loc_stmt = loc_stmt.where(WarehouseLocation.warehouse_id == wh.id)
        if (await session.execute(loc_stmt)).scalar_one_or_none() is None:
            raise ValidationError(
                "Warehouse location does not belong to this organization or warehouse."
            )

    can_override = prod.allow_negative_stock and "inventory.override_negative" in tenant.permissions
    bucket = "available"
    unit_cost = money(payload.unit_cost) if payload.unit_cost is not None else prod.cost_price

    if payload.movement_type == "damaged":
        if delta <= ZERO_QTY:
            raise ValidationError("Damaged stock movement quantity must be positive.")
        bucket = "damaged"
        if wh is not None:
            lvl = await _get_or_create_stock_level(
                session, org_id=org_id, warehouse_id=wh.id, product_id=prod.id
            )
            avail = qty(lvl.on_hand_qty - lvl.reserved_qty - lvl.damaged_qty)
            if delta > avail and not can_override:
                raise ConflictError(
                    f"Insufficient available stock in {wh.name} to mark {delta} as damaged."
                )
            lvl.damaged_qty = qty(lvl.damaged_qty + delta)
        new_balance = prod.stock_quantity
    else:
        new_balance = qty(prod.stock_quantity + delta)
        if new_balance < ZERO_QTY and not can_override:
            raise ConflictError(
                f"Negative stock prevented for SKU {prod.sku} "
                f"(current {prod.stock_quantity}, requested delta {delta})."
            )
        if wh is not None:
            lvl = await _get_or_create_stock_level(
                session, org_id=org_id, warehouse_id=wh.id, product_id=prod.id
            )
            new_wh_on_hand = qty(lvl.on_hand_qty + delta)
            if delta < ZERO_QTY:
                available_wh = qty(lvl.on_hand_qty - lvl.reserved_qty - lvl.damaged_qty)
                if abs(delta) > available_wh and not can_override:
                    raise ConflictError(
                        f"Insufficient available stock in {wh.name} for SKU {prod.sku} "
                        f"(available {available_wh}, requested {abs(delta)})."
                    )
            if new_wh_on_hand < ZERO_QTY and not can_override:
                raise ConflictError(
                    f"Warehouse {wh.name} cannot hold negative stock for SKU {prod.sku}."
                )
            # Weighted average cost update on inbound receipts with unit cost
            if delta > ZERO_QTY and unit_cost is not None and new_wh_on_hand > ZERO_QTY:
                prev_val = max(ZERO_QTY, lvl.on_hand_qty) * lvl.avg_unit_cost
                new_val = prev_val + (delta * unit_cost)
                lvl.avg_unit_cost = money(new_val / new_wh_on_hand)
                prod.cost_price = lvl.avg_unit_cost
            lvl.on_hand_qty = new_wh_on_hand
        prod.stock_quantity = new_balance
        prod.track_inventory = True

    mv = ERPInventoryMovement(
        organization_id=org_id,
        product_id=prod.id,
        warehouse_id=wh.id if wh else None,
        location_id=payload.location_id,
        movement_type=payload.movement_type,
        stock_bucket=bucket,
        quantity_delta=delta,
        balance_after=new_balance,
        unit_cost=unit_cost,
        source_module=source_module,
        reference_type=payload.reference_type.strip() or "manual",
        reference_id=payload.reference_id.strip(),
        idempotency_key=payload.idempotency_key.strip() if payload.idempotency_key else None,
        notes=payload.notes.strip(),
        actor_user_id=tenant.user_id,
    )
    session.add(mv)
    await session.flush()
    await record_audit_event(
        session,
        action="inventory.movement.record",
        entity_type="erp_inventory_movement",
        entity_id=str(mv.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={
            "sku": prod.sku,
            "movement_type": mv.movement_type,
            "delta": str(delta),
            "balance_after": str(new_balance),
        },
    )
    if prod.reorder_point > ZERO_QTY and prod.stock_quantity <= prod.reorder_point:
        await dispatch_workflow_event(
            session,
            organization_id=org_id,
            event_type="inventory.low_stock",
            event_id=f"{prod.id}:{mv.id}",
            payload={
                "product_id": str(prod.id),
                "sku": prod.sku,
                "stock_quantity": str(prod.stock_quantity),
                "reorder_point": str(prod.reorder_point),
            },
            tenant=tenant,
        )
    if commit:
        await session.commit()
    return mv


async def update_product_inventory_policy(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    product_id: uuid.UUID,
    payload: InventoryProductPolicyUpdate,
    ip_address: str,
) -> ERPProduct:
    prod = (
        await session.execute(
            select(ERPProduct).where(
                ERPProduct.id == product_id, ERPProduct.organization_id == tenant.organization_id
            )
        )
    ).scalar_one_or_none()
    if prod is None:
        raise NotFoundError("Product was not found.")
    fields = payload.model_fields_set
    if (
        "allow_negative_stock" in fields
        and payload.allow_negative_stock
        and "inventory.override_negative" not in tenant.permissions
    ):
        raise AuthorizationError(
            "Enabling allow_negative_stock requires inventory.override_negative."
        )
    if "min_stock_level" in fields and payload.min_stock_level is not None:
        prod.min_stock_level = qty(payload.min_stock_level)
    if "max_stock_level" in fields:
        prod.max_stock_level = (
            qty(payload.max_stock_level) if payload.max_stock_level is not None else None
        )
    if "reorder_point" in fields and payload.reorder_point is not None:
        prod.reorder_point = qty(payload.reorder_point)
    if "reorder_quantity" in fields and payload.reorder_quantity is not None:
        prod.reorder_quantity = qty(payload.reorder_quantity)
    if "valuation_method" in fields and payload.valuation_method is not None:
        prod.valuation_method = payload.valuation_method
    if "allow_negative_stock" in fields and payload.allow_negative_stock is not None:
        prod.allow_negative_stock = payload.allow_negative_stock
    if "track_inventory" in fields and payload.track_inventory is not None:
        prod.track_inventory = payload.track_inventory
    await record_audit_event(
        session,
        action="inventory.policy.update",
        entity_type="erp_product",
        entity_id=str(prod.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"sku": prod.sku, "reorder_point": str(prod.reorder_point)},
    )
    await session.commit()
    await session.refresh(prod)
    return prod


async def get_inventory_items_health(
    session: AsyncSession, *, tenant: TenantContext
) -> list[InventoryItemHealthRead]:
    org_id = tenant.organization_id
    include_cost = can_view_product_cost(tenant)
    prods = (
        (
            await session.execute(
                select(ERPProduct)
                .where(ERPProduct.organization_id == org_id, ERPProduct.track_inventory.is_(True))
                .order_by(ERPProduct.sku.asc())
            )
        )
        .scalars()
        .all()
    )
    wh_agg = (
        await session.execute(
            select(
                WarehouseStockLevel.product_id,
                func.coalesce(func.sum(WarehouseStockLevel.reserved_qty), 0),
                func.coalesce(func.sum(WarehouseStockLevel.damaged_qty), 0),
                func.coalesce(func.sum(WarehouseStockLevel.in_transit_qty), 0),
            )
            .where(WarehouseStockLevel.organization_id == org_id)
            .group_by(WarehouseStockLevel.product_id)
        )
    ).all()
    agg_map = {
        pid: (qty(Decimal(str(r))), qty(Decimal(str(d))), qty(Decimal(str(t))))
        for pid, r, d, t in wh_agg
    }
    res_agg = (
        await session.execute(
            select(
                InventoryReservation.product_id,
                func.coalesce(func.sum(InventoryReservation.quantity), 0),
            )
            .where(
                InventoryReservation.organization_id == org_id,
                InventoryReservation.status == "active",
            )
            .group_by(InventoryReservation.product_id)
        )
    ).all()
    res_map = {pid: qty(Decimal(str(q))) for pid, q in res_agg}

    items: list[InventoryItemHealthRead] = []
    for p in prods:
        r_wh, d_wh, t_wh = agg_map.get(p.id, (ZERO_QTY, ZERO_QTY, ZERO_QTY))
        reserved = max(r_wh, res_map.get(p.id, ZERO_QTY))
        avail = qty(p.stock_quantity - reserved - d_wh)
        cost = p.cost_price if include_cost else None
        val = money(p.stock_quantity * cost) if (include_cost and cost is not None) else None
        items.append(
            InventoryItemHealthRead(
                product_id=p.id,
                sku=p.sku,
                name=p.name,
                category=p.category,
                unit=p.unit,
                track_inventory=p.track_inventory,
                on_hand_qty=p.stock_quantity,
                reserved_qty=reserved,
                damaged_qty=d_wh,
                in_transit_qty=t_wh,
                available_qty=avail,
                min_stock_level=p.min_stock_level,
                max_stock_level=p.max_stock_level,
                reorder_point=p.reorder_point,
                reorder_quantity=p.reorder_quantity,
                valuation_method=p.valuation_method,
                allow_negative_stock=p.allow_negative_stock,
                unit_cost=cost,
                stock_value=val,
                below_reorder=p.reorder_point > ZERO_QTY and avail <= p.reorder_point,
            )
        )
    return items


async def get_inventory_summary(
    session: AsyncSession, *, tenant: TenantContext
) -> InventorySummaryRead:
    items = await get_inventory_items_health(session, tenant=tenant)
    active_res = int(
        (
            await session.execute(
                select(func.count(InventoryReservation.id)).where(
                    InventoryReservation.organization_id == tenant.organization_id,
                    InventoryReservation.status == "active",
                )
            )
        ).scalar_one()
    )
    include_cost = can_view_product_cost(tenant)
    val_total = (
        money(sum((i.stock_value for i in items if i.stock_value is not None), Decimal("0.00")))
        if include_cost
        else None
    )
    return InventorySummaryRead(
        tracked_skus=len(items),
        total_on_hand_units=qty(sum((i.on_hand_qty for i in items), ZERO_QTY)),
        total_reserved_units=qty(sum((i.reserved_qty for i in items), ZERO_QTY)),
        total_damaged_units=qty(sum((i.damaged_qty for i in items), ZERO_QTY)),
        total_available_units=qty(sum((i.available_qty for i in items), ZERO_QTY)),
        low_stock_count=sum(1 for i in items if i.below_reorder),
        active_reservations=active_res,
        estimated_stock_value=val_total,
    )


async def list_inventory_movements(
    session: AsyncSession, *, tenant: TenantContext, limit: int = 100
) -> list[InventoryMovementV2Read]:
    include_cost = can_view_product_cost(tenant)
    rows = (
        await session.execute(
            select(ERPInventoryMovement, ERPProduct, Warehouse)
            .join(ERPProduct, ERPProduct.id == ERPInventoryMovement.product_id)
            .outerjoin(Warehouse, Warehouse.id == ERPInventoryMovement.warehouse_id)
            .where(ERPInventoryMovement.organization_id == tenant.organization_id)
            .order_by(ERPInventoryMovement.created_at.desc())
            .limit(limit)
        )
    ).all()
    return [
        InventoryMovementV2Read(
            id=mv.id,
            product_id=mv.product_id,
            product_sku=prod.sku,
            product_name=prod.name,
            warehouse_id=mv.warehouse_id,
            warehouse_name=wh.name if wh else None,
            movement_type=mv.movement_type,
            stock_bucket=mv.stock_bucket,
            quantity_delta=mv.quantity_delta,
            balance_after=mv.balance_after,
            unit_cost=mv.unit_cost if include_cost else None,
            source_module=mv.source_module,
            reference_type=mv.reference_type,
            reference_id=mv.reference_id,
            notes=mv.notes,
            created_at=mv.created_at,
        )
        for mv, prod, wh in rows
    ]


# ---- Reservations ----


async def create_reservation(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: InventoryReservationCreate,
    ip_address: str,
    source_module: str = "inventory",
    idempotency_key: str | None = None,
    commit: bool = True,
) -> InventoryReservationRead:
    org_id = tenant.organization_id
    if idempotency_key:
        existing_mv = (
            await session.execute(
                select(ERPInventoryMovement).where(
                    ERPInventoryMovement.organization_id == org_id,
                    ERPInventoryMovement.idempotency_key == idempotency_key,
                )
            )
        ).scalar_one_or_none()
        if existing_mv is not None and payload.reference_type and payload.reference_id:
            existing_res = (
                await session.execute(
                    select(InventoryReservation)
                    .where(
                        InventoryReservation.organization_id == org_id,
                        InventoryReservation.reference_type == payload.reference_type.strip(),
                        InventoryReservation.reference_id == payload.reference_id.strip(),
                    )
                    .options(
                        selectinload(InventoryReservation.product),
                        selectinload(InventoryReservation.warehouse),
                    )
                    .order_by(InventoryReservation.created_at.desc())
                    .limit(1)
                )
            ).scalar_one_or_none()
            if existing_res is not None:
                return InventoryReservationRead(
                    id=existing_res.id,
                    product_id=existing_res.product_id,
                    product_sku=existing_res.product.sku,
                    product_name=existing_res.product.name,
                    warehouse_id=existing_res.warehouse_id,
                    warehouse_name=existing_res.warehouse.name,
                    quantity=existing_res.quantity,
                    reference_type=existing_res.reference_type,
                    reference_id=existing_res.reference_id,
                    status=existing_res.status,
                    notes=existing_res.notes,
                    created_at=existing_res.created_at,
                )
    prod = (
        await session.execute(
            select(ERPProduct)
            .where(ERPProduct.id == payload.product_id, ERPProduct.organization_id == org_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    wh = (
        await session.execute(
            select(Warehouse).where(
                Warehouse.id == payload.warehouse_id, Warehouse.organization_id == org_id
            )
        )
    ).scalar_one_or_none()
    if prod is None or wh is None:
        raise ValidationError("Product and warehouse must belong to this organization.")
    if not prod.track_inventory:
        raise ValidationError(
            f"Product {prod.sku} does not track inventory; enable inventory tracking first."
        )
    lvl = await _get_or_create_stock_level(
        session, org_id=org_id, warehouse_id=wh.id, product_id=prod.id
    )
    q = qty(payload.quantity)
    avail = qty(lvl.on_hand_qty - lvl.reserved_qty - lvl.damaged_qty)
    if q > avail:
        raise ConflictError(
            f"Cannot reserve {q} units of {prod.sku} in {wh.name}; only {avail} available."
        )
    lvl.reserved_qty = qty(lvl.reserved_qty + q)
    res = InventoryReservation(
        organization_id=org_id,
        product_id=prod.id,
        warehouse_id=wh.id,
        quantity=q,
        reference_type=payload.reference_type.strip(),
        reference_id=payload.reference_id.strip(),
        status="active",
        notes=payload.notes.strip(),
        created_by_user_id=tenant.user_id,
    )
    session.add(res)
    session.add(
        ERPInventoryMovement(
            organization_id=org_id,
            product_id=prod.id,
            warehouse_id=wh.id,
            movement_type="reservation",
            stock_bucket="reserved",
            quantity_delta=q,
            balance_after=prod.stock_quantity,
            source_module=source_module,
            reference_type=res.reference_type,
            reference_id=res.reference_id,
            idempotency_key=idempotency_key,
            notes=res.notes or "Stock reserved",
            actor_user_id=tenant.user_id,
        )
    )
    await session.flush()
    await record_audit_event(
        session,
        action="inventory.reservation.create",
        entity_type="inventory_reservation",
        entity_id=str(res.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={
            "sku": prod.sku,
            "qty": str(q),
            "warehouse": wh.code,
            "source_module": source_module,
            "reference_type": res.reference_type,
            "reference_id": res.reference_id,
        },
    )
    if commit:
        await session.commit()
    return InventoryReservationRead(
        id=res.id,
        product_id=prod.id,
        product_sku=prod.sku,
        product_name=prod.name,
        warehouse_id=wh.id,
        warehouse_name=wh.name,
        quantity=res.quantity,
        reference_type=res.reference_type,
        reference_id=res.reference_id,
        status=res.status,
        notes=res.notes,
        created_at=res.created_at,
    )


async def list_reservations(
    session: AsyncSession, *, tenant: TenantContext
) -> list[InventoryReservationRead]:
    rows = (
        (
            await session.execute(
                select(InventoryReservation)
                .where(InventoryReservation.organization_id == tenant.organization_id)
                .options(
                    selectinload(InventoryReservation.product),
                    selectinload(InventoryReservation.warehouse),
                )
                .order_by(InventoryReservation.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return [
        InventoryReservationRead(
            id=r.id,
            product_id=r.product_id,
            product_sku=r.product.sku,
            product_name=r.product.name,
            warehouse_id=r.warehouse_id,
            warehouse_name=r.warehouse.name,
            quantity=r.quantity,
            reference_type=r.reference_type,
            reference_id=r.reference_id,
            status=r.status,
            notes=r.notes,
            created_at=r.created_at,
        )
        for r in rows
    ]


async def release_reservation(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    reservation_id: uuid.UUID,
    fulfill: bool,
    ip_address: str,
    source_module: str = "inventory",
    commit: bool = True,
) -> InventoryReservationRead:
    org_id = tenant.organization_id
    res = (
        await session.execute(
            select(InventoryReservation)
            .where(
                InventoryReservation.id == reservation_id,
                InventoryReservation.organization_id == org_id,
            )
            .options(
                selectinload(InventoryReservation.product),
                selectinload(InventoryReservation.warehouse),
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if res is None:
        raise NotFoundError("Reservation was not found.")
    if res.status != "active":
        raise ConflictError(f"Reservation is already {res.status}.")
    lvl = await _get_or_create_stock_level(
        session, org_id=org_id, warehouse_id=res.warehouse_id, product_id=res.product_id
    )
    lvl.reserved_qty = max(ZERO_QTY, qty(lvl.reserved_qty - res.quantity))
    if fulfill:
        prod = (
            await session.execute(
                select(ERPProduct).where(ERPProduct.id == res.product_id).with_for_update()
            )
        ).scalar_one()
        lvl.on_hand_qty = max(ZERO_QTY, qty(lvl.on_hand_qty - res.quantity))
        prod.stock_quantity = max(ZERO_QTY, qty(prod.stock_quantity - res.quantity))
        res.status = "fulfilled"
        session.add(
            ERPInventoryMovement(
                organization_id=org_id,
                product_id=res.product_id,
                warehouse_id=res.warehouse_id,
                movement_type="sales_deduction",
                stock_bucket="available",
                quantity_delta=-res.quantity,
                balance_after=prod.stock_quantity,
                source_module=source_module,
                reference_type=res.reference_type,
                reference_id=res.reference_id,
                notes="Reservation fulfilled",
                actor_user_id=tenant.user_id,
            )
        )
    else:
        res.status = "released"
        session.add(
            ERPInventoryMovement(
                organization_id=org_id,
                product_id=res.product_id,
                warehouse_id=res.warehouse_id,
                movement_type="reservation_release",
                stock_bucket="reserved",
                quantity_delta=-res.quantity,
                balance_after=res.product.stock_quantity,
                source_module=source_module,
                reference_type=res.reference_type,
                reference_id=res.reference_id,
                notes="Reservation released",
                actor_user_id=tenant.user_id,
            )
        )
    await record_audit_event(
        session,
        action=f"inventory.reservation.{res.status}",
        entity_type="inventory_reservation",
        entity_id=str(res.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"sku": res.product.sku, "status": res.status, "source_module": source_module},
    )
    if commit:
        await session.commit()
    return InventoryReservationRead(
        id=res.id,
        product_id=res.product_id,
        product_sku=res.product.sku,
        product_name=res.product.name,
        warehouse_id=res.warehouse_id,
        warehouse_name=res.warehouse.name,
        quantity=res.quantity,
        reference_type=res.reference_type,
        reference_id=res.reference_id,
        status=res.status,
        notes=res.notes,
        created_at=res.created_at,
    )


# ---- Reconciliations ----


async def create_reconciliation(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: InventoryReconciliationCreate,
    ip_address: str,
) -> InventoryReconciliationRead:
    org_id = tenant.organization_id
    wh = (
        await session.execute(
            select(Warehouse).where(
                Warehouse.id == payload.warehouse_id, Warehouse.organization_id == org_id
            )
        )
    ).scalar_one_or_none()
    if wh is None:
        raise ValidationError("Warehouse does not belong to this organization.")
    rec = InventoryReconciliation(
        organization_id=org_id,
        reference_number=_gen_ref("REC"),
        warehouse_id=wh.id,
        reconciliation_date=payload.reconciliation_date or org_today(tenant.organization_timezone),
        status="draft",
        notes=payload.notes.strip(),
    )
    session.add(rec)
    await session.flush()
    for it in payload.items:
        prod = (
            await session.execute(
                select(ERPProduct).where(
                    ERPProduct.id == it.product_id, ERPProduct.organization_id == org_id
                )
            )
        ).scalar_one_or_none()
        if prod is None:
            raise ValidationError("Product does not belong to this organization.")
        lvl = (
            await session.execute(
                select(WarehouseStockLevel).where(
                    WarehouseStockLevel.organization_id == org_id,
                    WarehouseStockLevel.warehouse_id == wh.id,
                    WarehouseStockLevel.product_id == prod.id,
                )
            )
        ).scalar_one_or_none()
        sys_qty = lvl.on_hand_qty if lvl else ZERO_QTY
        counted = qty(it.counted_qty)
        session.add(
            InventoryReconciliationItem(
                organization_id=org_id,
                reconciliation_id=rec.id,
                product_id=prod.id,
                system_qty=sys_qty,
                counted_qty=counted,
                variance_qty=qty(counted - sys_qty),
                notes=it.notes.strip(),
            )
        )
    await session.flush()
    await record_audit_event(
        session,
        action="inventory.reconciliation.create",
        entity_type="inventory_reconciliation",
        entity_id=str(rec.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"ref": rec.reference_number},
    )
    await session.commit()
    return await get_reconciliation_read(session, org_id, rec.id)


async def get_reconciliation_read(
    session: AsyncSession, org_id: uuid.UUID, rec_id: uuid.UUID
) -> InventoryReconciliationRead:
    rec = (
        await session.execute(
            select(InventoryReconciliation)
            .where(
                InventoryReconciliation.id == rec_id,
                InventoryReconciliation.organization_id == org_id,
            )
            .options(
                selectinload(InventoryReconciliation.warehouse),
                selectinload(InventoryReconciliation.items).selectinload(
                    InventoryReconciliationItem.product
                ),
            )
        )
    ).scalar_one()
    return InventoryReconciliationRead(
        id=rec.id,
        reference_number=rec.reference_number,
        warehouse_id=rec.warehouse_id,
        warehouse_name=rec.warehouse.name,
        reconciliation_date=rec.reconciliation_date,
        status=rec.status,
        notes=rec.notes,
        posted_at=rec.posted_at,
        created_at=rec.created_at,
        items=[
            InventoryReconciliationItemRead(
                id=i.id,
                product_id=i.product_id,
                product_sku=i.product.sku,
                product_name=i.product.name,
                system_qty=i.system_qty,
                counted_qty=i.counted_qty,
                variance_qty=i.variance_qty,
                notes=i.notes,
            )
            for i in rec.items
        ],
    )


async def list_reconciliations(
    session: AsyncSession, *, tenant: TenantContext
) -> list[InventoryReconciliationRead]:
    rows = (
        (
            await session.execute(
                select(InventoryReconciliation)
                .where(InventoryReconciliation.organization_id == tenant.organization_id)
                .options(
                    selectinload(InventoryReconciliation.warehouse),
                    selectinload(InventoryReconciliation.items).selectinload(
                        InventoryReconciliationItem.product
                    ),
                )
                .order_by(InventoryReconciliation.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return [
        InventoryReconciliationRead(
            id=rec.id,
            reference_number=rec.reference_number,
            warehouse_id=rec.warehouse_id,
            warehouse_name=rec.warehouse.name,
            reconciliation_date=rec.reconciliation_date,
            status=rec.status,
            notes=rec.notes,
            posted_at=rec.posted_at,
            created_at=rec.created_at,
            items=[
                InventoryReconciliationItemRead(
                    id=i.id,
                    product_id=i.product_id,
                    product_sku=i.product.sku,
                    product_name=i.product.name,
                    system_qty=i.system_qty,
                    counted_qty=i.counted_qty,
                    variance_qty=i.variance_qty,
                    notes=i.notes,
                )
                for i in rec.items
            ],
        )
        for rec in rows
    ]


async def post_reconciliation(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    reconciliation_id: uuid.UUID,
    ip_address: str,
) -> InventoryReconciliationRead:
    org_id = tenant.organization_id
    rec = (
        await session.execute(
            select(InventoryReconciliation)
            .where(
                InventoryReconciliation.id == reconciliation_id,
                InventoryReconciliation.organization_id == org_id,
            )
            .options(selectinload(InventoryReconciliation.items))
            .with_for_update()
        )
    ).scalar_one_or_none()
    if rec is None:
        raise NotFoundError("Reconciliation was not found.")
    if rec.status != "draft":
        raise ConflictError("Reconciliation has already been posted.")
    for item in rec.items:
        if item.variance_qty != ZERO_QTY:
            await apply_stock_movement(
                session,
                tenant=tenant,
                payload=InventoryMovementCreate(
                    product_id=item.product_id,
                    warehouse_id=rec.warehouse_id,
                    movement_type="manual_adjustment",
                    quantity_delta=item.variance_qty,
                    reference_type="reconciliation",
                    reference_id=rec.reference_number,
                    idempotency_key=f"rec:{rec.id}:{item.id}",
                    notes=f"Physical count reconciliation ({rec.reference_number})",
                ),
                ip_address=ip_address,
                source_module="inventory",
                commit=False,
            )
    rec.status = "posted"
    rec.posted_by_user_id = tenant.user_id
    rec.posted_at = datetime.now(UTC)
    await record_audit_event(
        session,
        action="inventory.reconciliation.post",
        entity_type="inventory_reconciliation",
        entity_id=str(rec.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"ref": rec.reference_number},
    )
    await session.commit()
    return await get_reconciliation_read(session, org_id, rec.id)


# ---- Warehouses, Zones, Locations & Stock Levels ----


async def list_warehouses(session: AsyncSession, *, tenant: TenantContext) -> list[Warehouse]:
    rows = (
        (
            await session.execute(
                select(Warehouse)
                .where(Warehouse.organization_id == tenant.organization_id)
                .order_by(Warehouse.is_default.desc(), Warehouse.name.asc())
            )
        )
        .scalars()
        .all()
    )
    return list(rows)


async def create_warehouse(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: WarehouseCreate,
    ip_address: str,
) -> Warehouse:
    org_id = tenant.organization_id
    code = payload.code.strip().upper()
    dup = (
        await session.execute(
            select(Warehouse.id).where(Warehouse.organization_id == org_id, Warehouse.code == code)
        )
    ).scalar_one_or_none()
    if dup is not None:
        raise ConflictError(f"Warehouse code '{code}' already exists.")
    if payload.is_default:
        existing_defs = (
            (
                await session.execute(
                    select(Warehouse).where(
                        Warehouse.organization_id == org_id, Warehouse.is_default.is_(True)
                    )
                )
            )
            .scalars()
            .all()
        )
        for ed in existing_defs:
            ed.is_default = False
    wh = Warehouse(
        organization_id=org_id,
        code=code,
        name=payload.name.strip(),
        warehouse_type=payload.warehouse_type,
        address=payload.address.strip(),
        city=payload.city.strip(),
        country=payload.country.strip(),
        is_default=payload.is_default,
    )
    session.add(wh)
    await session.flush()
    await record_audit_event(
        session,
        action="warehouse.create",
        entity_type="warehouse",
        entity_id=str(wh.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"code": wh.code, "name": wh.name},
    )
    await session.commit()
    await session.refresh(wh)
    return wh


async def create_warehouse_zone(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    warehouse_id: uuid.UUID,
    payload: WarehouseZoneCreate,
    ip_address: str,
) -> WarehouseZone:
    org_id = tenant.organization_id
    wh = (
        await session.execute(
            select(Warehouse.id).where(
                Warehouse.id == warehouse_id, Warehouse.organization_id == org_id
            )
        )
    ).scalar_one_or_none()
    if wh is None:
        raise NotFoundError("Warehouse was not found.")
    zone = WarehouseZone(
        organization_id=org_id,
        warehouse_id=warehouse_id,
        code=payload.code.strip().upper(),
        name=payload.name.strip(),
        zone_type=payload.zone_type,
    )
    session.add(zone)
    await session.flush()
    await record_audit_event(
        session,
        action="warehouse.zone.create",
        entity_type="warehouse_zone",
        entity_id=str(zone.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"code": zone.code},
    )
    await session.commit()
    await session.refresh(zone)
    return zone


async def list_warehouse_zones(
    session: AsyncSession, *, tenant: TenantContext, warehouse_id: uuid.UUID
) -> list[WarehouseZone]:
    rows = (
        (
            await session.execute(
                select(WarehouseZone)
                .where(
                    WarehouseZone.organization_id == tenant.organization_id,
                    WarehouseZone.warehouse_id == warehouse_id,
                )
                .order_by(WarehouseZone.code.asc())
            )
        )
        .scalars()
        .all()
    )
    return list(rows)


async def create_warehouse_location(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    warehouse_id: uuid.UUID,
    payload: WarehouseLocationCreate,
    ip_address: str,
) -> WarehouseLocation:
    org_id = tenant.organization_id
    wh = (
        await session.execute(
            select(Warehouse.id).where(
                Warehouse.id == warehouse_id, Warehouse.organization_id == org_id
            )
        )
    ).scalar_one_or_none()
    if wh is None:
        raise NotFoundError("Warehouse was not found.")
    if payload.zone_id is not None:
        z = (
            await session.execute(
                select(WarehouseZone.id).where(
                    WarehouseZone.id == payload.zone_id,
                    WarehouseZone.warehouse_id == warehouse_id,
                    WarehouseZone.organization_id == org_id,
                )
            )
        ).scalar_one_or_none()
        if z is None:
            raise ValidationError("Zone does not belong to this warehouse.")
    loc = WarehouseLocation(
        organization_id=org_id,
        warehouse_id=warehouse_id,
        zone_id=payload.zone_id,
        code=payload.code.strip().upper(),
        aisle=payload.aisle.strip(),
        rack=payload.rack.strip(),
        bin_label=payload.bin_label.strip(),
    )
    session.add(loc)
    await session.flush()
    await record_audit_event(
        session,
        action="warehouse.location.create",
        entity_type="warehouse_location",
        entity_id=str(loc.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"code": loc.code},
    )
    await session.commit()
    await session.refresh(loc)
    return loc


async def list_warehouse_locations(
    session: AsyncSession, *, tenant: TenantContext, warehouse_id: uuid.UUID
) -> list[WarehouseLocation]:
    rows = (
        (
            await session.execute(
                select(WarehouseLocation)
                .where(
                    WarehouseLocation.organization_id == tenant.organization_id,
                    WarehouseLocation.warehouse_id == warehouse_id,
                )
                .order_by(WarehouseLocation.code.asc())
            )
        )
        .scalars()
        .all()
    )
    return list(rows)


async def list_warehouse_stock_levels(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    warehouse_id: uuid.UUID | None = None,
) -> list[WarehouseStockLevelRead]:
    include_cost = can_view_product_cost(tenant)
    stmt = (
        select(WarehouseStockLevel)
        .where(WarehouseStockLevel.organization_id == tenant.organization_id)
        .options(
            selectinload(WarehouseStockLevel.warehouse),
            selectinload(WarehouseStockLevel.product),
        )
    )
    if warehouse_id is not None:
        stmt = stmt.where(WarehouseStockLevel.warehouse_id == warehouse_id)
    rows = (await session.execute(stmt)).scalars().all()
    return [
        WarehouseStockLevelRead(
            id=r.id,
            warehouse_id=r.warehouse_id,
            warehouse_code=r.warehouse.code,
            warehouse_name=r.warehouse.name,
            product_id=r.product_id,
            product_sku=r.product.sku,
            product_name=r.product.name,
            on_hand_qty=r.on_hand_qty,
            reserved_qty=r.reserved_qty,
            damaged_qty=r.damaged_qty,
            in_transit_qty=r.in_transit_qty,
            available_qty=qty(r.on_hand_qty - r.reserved_qty - r.damaged_qty),
            avg_unit_cost=r.avg_unit_cost if include_cost else None,
        )
        for r in rows
    ]


# ---- Warehouse Transfer Lifecycle ----


def _transfer_to_read(tr: WarehouseTransfer) -> WarehouseTransferRead:
    return WarehouseTransferRead(
        id=tr.id,
        transfer_number=tr.transfer_number,
        source_warehouse_id=tr.source_warehouse_id,
        source_warehouse_name=tr.source_warehouse.name,
        destination_warehouse_id=tr.destination_warehouse_id,
        destination_warehouse_name=tr.destination_warehouse.name,
        status=tr.status,
        dispatched_at=tr.dispatched_at,
        received_at=tr.received_at,
        completed_at=tr.completed_at,
        notes=tr.notes,
        created_at=tr.created_at,
        items=[
            WarehouseTransferItemRead(
                id=i.id,
                product_id=i.product_id,
                product_sku=i.product.sku,
                product_name=i.product.name,
                requested_qty=i.requested_qty,
                dispatched_qty=i.dispatched_qty,
                received_qty=i.received_qty,
                damaged_qty=i.damaged_qty,
                discrepancy_qty=i.discrepancy_qty,
                discrepancy_notes=i.discrepancy_notes,
            )
            for i in tr.items
        ],
    )


async def _load_transfer(
    session: AsyncSession, org_id: uuid.UUID, transfer_id: uuid.UUID, *, for_update: bool = False
) -> WarehouseTransfer:
    stmt = (
        select(WarehouseTransfer)
        .where(
            WarehouseTransfer.id == transfer_id,
            WarehouseTransfer.organization_id == org_id,
        )
        .options(
            selectinload(WarehouseTransfer.source_warehouse),
            selectinload(WarehouseTransfer.destination_warehouse),
            selectinload(WarehouseTransfer.items).selectinload(WarehouseTransferItem.product),
        )
    )
    if for_update:
        stmt = stmt.with_for_update()
    tr = (await session.execute(stmt)).scalar_one_or_none()
    if tr is None:
        raise NotFoundError("Warehouse transfer was not found.")
    return tr


async def list_transfers(
    session: AsyncSession, *, tenant: TenantContext
) -> list[WarehouseTransferRead]:
    rows = (
        (
            await session.execute(
                select(WarehouseTransfer)
                .where(WarehouseTransfer.organization_id == tenant.organization_id)
                .options(
                    selectinload(WarehouseTransfer.source_warehouse),
                    selectinload(WarehouseTransfer.destination_warehouse),
                    selectinload(WarehouseTransfer.items).selectinload(
                        WarehouseTransferItem.product
                    ),
                )
                .order_by(WarehouseTransfer.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return [_transfer_to_read(t) for t in rows]


async def create_transfer(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: WarehouseTransferCreate,
    ip_address: str,
) -> WarehouseTransferRead:
    org_id = tenant.organization_id
    if payload.source_warehouse_id == payload.destination_warehouse_id:
        raise ValidationError("Source and destination warehouses must be different.")
    src = (
        await session.execute(
            select(Warehouse).where(
                Warehouse.id == payload.source_warehouse_id, Warehouse.organization_id == org_id
            )
        )
    ).scalar_one_or_none()
    dst = (
        await session.execute(
            select(Warehouse).where(
                Warehouse.id == payload.destination_warehouse_id,
                Warehouse.organization_id == org_id,
            )
        )
    ).scalar_one_or_none()
    if src is None or dst is None:
        raise ValidationError("Both warehouses must belong to this organization.")

    tr = WarehouseTransfer(
        organization_id=org_id,
        transfer_number=_gen_ref("TRF"),
        source_warehouse_id=src.id,
        destination_warehouse_id=dst.id,
        status="requested",
        requested_by_user_id=tenant.user_id,
        notes=payload.notes.strip(),
    )
    session.add(tr)
    await session.flush()

    for it in payload.items:
        prod = (
            await session.execute(
                select(ERPProduct).where(
                    ERPProduct.id == it.product_id, ERPProduct.organization_id == org_id
                )
            )
        ).scalar_one_or_none()
        if prod is None:
            raise ValidationError("Product does not belong to this organization.")
        session.add(
            WarehouseTransferItem(
                organization_id=org_id,
                transfer_id=tr.id,
                product_id=prod.id,
                requested_qty=qty(it.requested_qty),
            )
        )
    await session.flush()
    await record_audit_event(
        session,
        action="warehouse.transfer.request",
        entity_type="warehouse_transfer",
        entity_id=str(tr.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"transfer_number": tr.transfer_number, "src": src.code, "dst": dst.code},
    )
    await session.commit()
    return _transfer_to_read(await _load_transfer(session, org_id, tr.id))


async def approve_transfer(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    transfer_id: uuid.UUID,
    ip_address: str,
) -> WarehouseTransferRead:
    tr = await _load_transfer(session, tenant.organization_id, transfer_id, for_update=True)
    if tr.status != "requested":
        raise ConflictError(f"Only requested transfers can be approved (current: {tr.status}).")
    tr.status = "approved"
    tr.approved_by_user_id = tenant.user_id
    await record_audit_event(
        session,
        action="warehouse.transfer.approve",
        entity_type="warehouse_transfer",
        entity_id=str(tr.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"transfer_number": tr.transfer_number},
    )
    await session.commit()
    return _transfer_to_read(await _load_transfer(session, tenant.organization_id, tr.id))


async def dispatch_transfer(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    transfer_id: uuid.UUID,
    ip_address: str,
) -> WarehouseTransferRead:
    """Decrement source on_hand and put stock in destination in_transit (no double-counting)."""
    org_id = tenant.organization_id
    tr = await _load_transfer(session, org_id, transfer_id, for_update=True)
    if tr.status != "approved":
        raise ConflictError(f"Only approved transfers can be dispatched (current: {tr.status}).")

    for item in tr.items:
        src_lvl = await _get_or_create_stock_level(
            session,
            org_id=org_id,
            warehouse_id=tr.source_warehouse_id,
            product_id=item.product_id,
        )
        dst_lvl = await _get_or_create_stock_level(
            session,
            org_id=org_id,
            warehouse_id=tr.destination_warehouse_id,
            product_id=item.product_id,
        )
        avail = qty(src_lvl.on_hand_qty - src_lvl.reserved_qty - src_lvl.damaged_qty)
        if item.requested_qty > avail:
            raise ConflictError(
                f"Insufficient available stock in {tr.source_warehouse.name} for "
                f"{item.product.sku} (available {avail}, requested {item.requested_qty})."
            )
        src_lvl.on_hand_qty = qty(src_lvl.on_hand_qty - item.requested_qty)
        dst_lvl.in_transit_qty = qty(dst_lvl.in_transit_qty + item.requested_qty)
        if dst_lvl.avg_unit_cost == Decimal("0.00"):
            dst_lvl.avg_unit_cost = src_lvl.avg_unit_cost
        item.dispatched_qty = item.requested_qty
        session.add(
            ERPInventoryMovement(
                organization_id=org_id,
                product_id=item.product_id,
                warehouse_id=tr.source_warehouse_id,
                movement_type="warehouse_transfer",
                stock_bucket="available",
                quantity_delta=-item.requested_qty,
                balance_after=item.product.stock_quantity,
                source_module="warehouse",
                reference_type="warehouse_transfer_out",
                reference_id=tr.transfer_number,
                idempotency_key=f"trf-out:{tr.id.hex}:{item.id.hex}",
                notes=f"Dispatched to {tr.destination_warehouse.code}",
                actor_user_id=tenant.user_id,
            )
        )
        session.add(
            ERPInventoryMovement(
                organization_id=org_id,
                product_id=item.product_id,
                warehouse_id=tr.destination_warehouse_id,
                movement_type="warehouse_transfer",
                stock_bucket="in_transit",
                quantity_delta=item.requested_qty,
                balance_after=item.product.stock_quantity,
                source_module="warehouse",
                reference_type="warehouse_transfer_transit",
                reference_id=tr.transfer_number,
                idempotency_key=f"trf-tr:{tr.id.hex}:{item.id.hex}",
                notes=f"In transit from {tr.source_warehouse.code}",
                actor_user_id=tenant.user_id,
            )
        )

    tr.status = "dispatched"
    tr.dispatched_at = datetime.now(UTC)
    await record_audit_event(
        session,
        action="warehouse.transfer.dispatch",
        entity_type="warehouse_transfer",
        entity_id=str(tr.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"transfer_number": tr.transfer_number},
    )
    await session.commit()
    return _transfer_to_read(await _load_transfer(session, org_id, tr.id))


async def receive_transfer(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    transfer_id: uuid.UUID,
    payload: WarehouseTransferReceiveRequest,
    ip_address: str,
) -> WarehouseTransferRead:
    org_id = tenant.organization_id
    tr = await _load_transfer(session, org_id, transfer_id, for_update=True)
    if tr.status != "dispatched":
        raise ConflictError(f"Only dispatched transfers can be received (current: {tr.status}).")
    items_by_id = {i.id: i for i in tr.items}
    for rec_item in payload.items:
        item = items_by_id.get(rec_item.item_id)
        if item is None:
            raise ValidationError("Transfer item does not belong to this transfer.")
        rcv = qty(rec_item.received_qty)
        dmg = qty(rec_item.damaged_qty)
        if rcv + dmg > item.dispatched_qty:
            raise ValidationError(
                f"Received ({rcv}) + damaged ({dmg}) exceeds dispatched ({item.dispatched_qty})."
            )
        disc = qty(item.dispatched_qty - rcv - dmg)
        dst_lvl = await _get_or_create_stock_level(
            session,
            org_id=org_id,
            warehouse_id=tr.destination_warehouse_id,
            product_id=item.product_id,
        )
        dst_lvl.in_transit_qty = max(ZERO_QTY, qty(dst_lvl.in_transit_qty - item.dispatched_qty))
        dst_lvl.on_hand_qty = qty(dst_lvl.on_hand_qty + rcv + dmg)
        dst_lvl.damaged_qty = qty(dst_lvl.damaged_qty + dmg)
        item.received_qty = rcv
        item.damaged_qty = dmg
        item.discrepancy_qty = disc
        item.discrepancy_notes = rec_item.discrepancy_notes.strip()

        if disc > ZERO_QTY:
            prod = (
                await session.execute(
                    select(ERPProduct).where(ERPProduct.id == item.product_id).with_for_update()
                )
            ).scalar_one()
            prod.stock_quantity = max(ZERO_QTY, qty(prod.stock_quantity - disc))

        session.add(
            ERPInventoryMovement(
                organization_id=org_id,
                product_id=item.product_id,
                warehouse_id=tr.destination_warehouse_id,
                movement_type="warehouse_transfer",
                stock_bucket="available",
                quantity_delta=rcv,
                balance_after=item.product.stock_quantity,
                source_module="warehouse",
                reference_type="warehouse_transfer_in",
                reference_id=tr.transfer_number,
                idempotency_key=f"trf-in:{tr.id.hex}:{item.id.hex}",
                notes=f"Received from {tr.source_warehouse.code} (discrepancy {disc})",
                actor_user_id=tenant.user_id,
            )
        )

    tr.status = "received"
    tr.received_at = datetime.now(UTC)
    await record_audit_event(
        session,
        action="warehouse.transfer.receive",
        entity_type="warehouse_transfer",
        entity_id=str(tr.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"transfer_number": tr.transfer_number},
    )
    await dispatch_workflow_event(
        session,
        organization_id=org_id,
        event_type="warehouse.transfer.received",
        event_id=str(tr.id),
        payload={"transfer_id": str(tr.id), "transfer_number": tr.transfer_number},
        tenant=tenant,
    )
    await session.commit()
    return _transfer_to_read(await _load_transfer(session, org_id, tr.id))


async def complete_transfer(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    transfer_id: uuid.UUID,
    ip_address: str,
) -> WarehouseTransferRead:
    tr = await _load_transfer(session, tenant.organization_id, transfer_id, for_update=True)
    if tr.status != "received":
        raise ConflictError(f"Only received transfers can be completed (current: {tr.status}).")
    tr.status = "completed"
    tr.completed_at = datetime.now(UTC)
    await record_audit_event(
        session,
        action="warehouse.transfer.complete",
        entity_type="warehouse_transfer",
        entity_id=str(tr.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"transfer_number": tr.transfer_number},
    )
    await session.commit()
    return _transfer_to_read(await _load_transfer(session, tenant.organization_id, tr.id))
