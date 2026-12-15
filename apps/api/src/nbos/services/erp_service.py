"""ERP Core service: products, inventory movements, customers, vendors, sales, and purchases."""

from __future__ import annotations

import secrets
import uuid
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.core.errors import ConflictError, NotFoundError, ValidationError
from nbos.db.models import (
    ERPCustomer,
    ERPDepartment,
    ERPInventoryMovement,
    ERPProduct,
    ERPPurchaseRecord,
    ERPSaleRecord,
    ERPVendor,
    Membership,
)
from nbos.db.repository import TenantContext, TenantScopedRepository
from nbos.schemas.erp import (
    ERPCustomerCreate,
    ERPCustomerUpdate,
    ERPDepartmentCreate,
    ERPOverviewSummary,
    ERPProductCreate,
    ERPProductUpdate,
    ERPPurchaseCreate,
    ERPPurchaseRead,
    ERPSaleCreate,
    ERPSaleRead,
    ERPStockAdjustmentCreate,
    ERPVendorCreate,
    ERPVendorUpdate,
)
from nbos.services.audit_service import record_audit_event


def _money(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _qty(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.001"), rounding=ROUND_HALF_UP)


def _gen_code(prefix: str) -> str:
    return f"{prefix}-{secrets.token_hex(3).upper()}"


async def find_or_create_customer_internal(
    session: AsyncSession,
    *,
    organization_id: uuid.UUID,
    name: str,
    email: str = "",
    phone: str = "",
    company_name: str = "",
) -> ERPCustomer:
    """Reuse canonical ERPCustomer by email (when present) or create a new customer cleanly."""
    clean_email = email.strip().lower()
    if clean_email:
        existing = (
            await session.execute(
                select(ERPCustomer).where(
                    ERPCustomer.organization_id == organization_id,
                    func.lower(ERPCustomer.email) == clean_email,
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            return existing

    customer = ERPCustomer(
        organization_id=organization_id,
        customer_code=_gen_code("CUS"),
        name=name.strip(),
        email=clean_email,
        phone=phone.strip(),
        company_name=company_name.strip(),
    )
    session.add(customer)
    await session.flush()
    return customer


# ---- Departments ----


async def list_departments(
    session: AsyncSession, *, tenant: TenantContext
) -> list[ERPDepartment]:
    rows = (
        await session.execute(
            select(ERPDepartment)
            .where(ERPDepartment.organization_id == tenant.organization_id)
            .order_by(ERPDepartment.name.asc())
        )
    ).scalars().all()
    return list(rows)


async def create_department(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: ERPDepartmentCreate,
    ip_address: str,
) -> ERPDepartment:
    code = payload.code.strip().upper()
    existing = (
        await session.execute(
            select(ERPDepartment).where(
                ERPDepartment.organization_id == tenant.organization_id,
                ERPDepartment.code == code,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError(f"Department code '{code}' already exists.")

    if payload.head_user_id is not None:
        member = (
            await session.execute(
                select(Membership).where(
                    Membership.organization_id == tenant.organization_id,
                    Membership.user_id == payload.head_user_id,
                    Membership.status == "active",
                )
            )
        ).scalar_one_or_none()
        if member is None:
            raise ValidationError("Department head must be an active organization member.")

    dept = ERPDepartment(
        organization_id=tenant.organization_id,
        code=code,
        name=payload.name.strip(),
        head_user_id=payload.head_user_id,
    )
    session.add(dept)
    await session.flush()
    await record_audit_event(
        session,
        action="erp.department.create",
        entity_type="erp_department",
        entity_id=str(dept.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"code": code},
    )
    await session.commit()
    await session.refresh(dept)
    return dept


# ---- Products & Services + Inventory ----


async def list_products(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    item_type: str | None = None,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[ERPProduct], int]:
    stmt = select(ERPProduct).where(ERPProduct.organization_id == tenant.organization_id)
    count_stmt = select(func.count(ERPProduct.id)).where(
        ERPProduct.organization_id == tenant.organization_id
    )
    filters = []
    if item_type:
        filters.append(ERPProduct.item_type == item_type)
    if search and search.strip():
        pat = f"%{search.strip()}%"
        filters.append(
            or_(
                ERPProduct.sku.ilike(pat),
                ERPProduct.name.ilike(pat),
                ERPProduct.category.ilike(pat),
            )
        )
    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (
        await session.execute(
            stmt.order_by(ERPProduct.name.asc()).limit(limit).offset(offset)
        )
    ).scalars().all()
    return list(rows), total


async def create_product(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: ERPProductCreate,
    ip_address: str,
) -> ERPProduct:
    sku = payload.sku.strip().upper()
    existing = (
        await session.execute(
            select(ERPProduct).where(
                ERPProduct.organization_id == tenant.organization_id,
                ERPProduct.sku == sku,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError(f"SKU '{sku}' already exists in this organization.")

    if payload.item_type == "service" and payload.track_inventory:
        raise ValidationError("Services cannot enable physical inventory tracking.")

    initial_stock = _qty(payload.stock_quantity) if payload.track_inventory else Decimal("0.000")
    product = ERPProduct(
        organization_id=tenant.organization_id,
        sku=sku,
        name=payload.name.strip(),
        item_type=payload.item_type,
        category=payload.category.strip(),
        description=payload.description.strip(),
        unit_price=_money(payload.unit_price),
        currency=payload.currency.upper(),
        track_inventory=payload.track_inventory,
        stock_quantity=initial_stock,
        is_active=True,
    )
    session.add(product)
    await session.flush()

    if product.track_inventory and initial_stock > Decimal("0"):
        session.add(
            ERPInventoryMovement(
                organization_id=tenant.organization_id,
                product_id=product.id,
                movement_type="in",
                quantity_delta=initial_stock,
                reference_type="opening_balance",
                reference_id=str(product.id),
                notes="Initial stock balance",
                actor_user_id=tenant.user_id,
            )
        )

    await record_audit_event(
        session,
        action="erp.product.create",
        entity_type="erp_product",
        entity_id=str(product.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"sku": sku, "item_type": product.item_type},
    )
    await session.commit()
    await session.refresh(product)
    return product


async def update_product(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    product_id: uuid.UUID,
    payload: ERPProductUpdate,
    ip_address: str,
) -> ERPProduct:
    repo = TenantScopedRepository(session, ERPProduct)
    product = await repo.get_by_id(tenant, product_id)
    if product is None:
        raise NotFoundError("Product or service was not found.")

    if payload.name is not None:
        product.name = payload.name.strip()
    if payload.category is not None:
        product.category = payload.category.strip()
    if payload.description is not None:
        product.description = payload.description.strip()
    if payload.unit_price is not None:
        product.unit_price = _money(payload.unit_price)
    if payload.is_active is not None:
        product.is_active = payload.is_active

    await record_audit_event(
        session,
        action="erp.product.update",
        entity_type="erp_product",
        entity_id=str(product.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
    )
    await session.commit()
    await session.refresh(product)
    return product


async def adjust_product_stock(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    product_id: uuid.UUID,
    payload: ERPStockAdjustmentCreate,
    ip_address: str,
) -> ERPProduct:
    repo = TenantScopedRepository(session, ERPProduct)
    product = await repo.get_by_id(tenant, product_id)
    if product is None:
        raise NotFoundError("Product was not found.")
    if not product.track_inventory:
        raise ValidationError("Inventory tracking is not enabled for this item.")

    delta = _qty(payload.quantity_delta)
    if delta == Decimal("0.000"):
        raise ValidationError("Stock adjustment delta cannot be zero.")

    next_qty = _qty(product.stock_quantity + delta)
    if next_qty < Decimal("0.000"):
        raise ConflictError(
            f"Stock adjustment rejected: resulting stock ({next_qty}) cannot be negative."
        )

    product.stock_quantity = next_qty
    session.add(
        ERPInventoryMovement(
            organization_id=tenant.organization_id,
            product_id=product.id,
            movement_type="adjustment",
            quantity_delta=delta,
            reference_type="manual_adjustment",
            reference_id=str(product.id),
            notes=payload.notes.strip(),
            actor_user_id=tenant.user_id,
        )
    )
    await record_audit_event(
        session,
        action="erp.inventory.adjust",
        entity_type="erp_product",
        entity_id=str(product.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"delta": str(delta), "new_stock": str(next_qty)},
    )
    await session.commit()
    await session.refresh(product)
    return product


async def list_inventory_movements(
    session: AsyncSession, *, tenant: TenantContext, product_id: uuid.UUID
) -> list[ERPInventoryMovement]:
    repo = TenantScopedRepository(session, ERPProduct)
    product = await repo.get_by_id(tenant, product_id)
    if product is None:
        raise NotFoundError("Product was not found.")
    rows = (
        await session.execute(
            select(ERPInventoryMovement)
            .where(
                ERPInventoryMovement.organization_id == tenant.organization_id,
                ERPInventoryMovement.product_id == product_id,
            )
            .order_by(ERPInventoryMovement.created_at.desc())
        )
    ).scalars().all()
    return list(rows)


# ---- Customers & Vendors ----


async def list_customers(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[ERPCustomer], int]:
    stmt = select(ERPCustomer).where(ERPCustomer.organization_id == tenant.organization_id)
    count_stmt = select(func.count(ERPCustomer.id)).where(
        ERPCustomer.organization_id == tenant.organization_id
    )
    if search and search.strip():
        pat = f"%{search.strip()}%"
        cond = or_(
            ERPCustomer.name.ilike(pat),
            ERPCustomer.email.ilike(pat),
            ERPCustomer.company_name.ilike(pat),
            ERPCustomer.customer_code.ilike(pat),
        )
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (
        await session.execute(
            stmt.order_by(ERPCustomer.created_at.desc()).limit(limit).offset(offset)
        )
    ).scalars().all()
    return list(rows), total


async def create_customer(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: ERPCustomerCreate,
    ip_address: str,
) -> ERPCustomer:
    code = (payload.customer_code or _gen_code("CUS")).strip().upper()
    existing = (
        await session.execute(
            select(ERPCustomer).where(
                ERPCustomer.organization_id == tenant.organization_id,
                ERPCustomer.customer_code == code,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError(f"Customer code '{code}' already exists.")

    customer = ERPCustomer(
        organization_id=tenant.organization_id,
        customer_code=code,
        name=payload.name.strip(),
        email=payload.email.strip().lower(),
        phone=payload.phone.strip(),
        company_name=payload.company_name.strip(),
        billing_address=payload.billing_address.strip(),
        tax_id=payload.tax_id.strip(),
        notes=payload.notes.strip(),
    )
    session.add(customer)
    await session.flush()
    await record_audit_event(
        session,
        action="erp.customer.create",
        entity_type="erp_customer",
        entity_id=str(customer.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"customer_code": code},
    )
    await session.commit()
    await session.refresh(customer)
    return customer


async def update_customer(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    customer_id: uuid.UUID,
    payload: ERPCustomerUpdate,
    ip_address: str,
) -> ERPCustomer:
    repo = TenantScopedRepository(session, ERPCustomer)
    customer = await repo.get_by_id(tenant, customer_id)
    if customer is None:
        raise NotFoundError("Customer was not found.")

    for field in (
        "name",
        "phone",
        "company_name",
        "billing_address",
        "tax_id",
        "status",
        "notes",
    ):
        val = getattr(payload, field)
        if val is not None:
            setattr(customer, field, val.strip() if isinstance(val, str) else val)
    if payload.email is not None:
        customer.email = payload.email.strip().lower()

    await record_audit_event(
        session,
        action="erp.customer.update",
        entity_type="erp_customer",
        entity_id=str(customer.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
    )
    await session.commit()
    await session.refresh(customer)
    return customer


async def list_vendors(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[ERPVendor], int]:
    stmt = select(ERPVendor).where(ERPVendor.organization_id == tenant.organization_id)
    count_stmt = select(func.count(ERPVendor.id)).where(
        ERPVendor.organization_id == tenant.organization_id
    )
    if search and search.strip():
        pat = f"%{search.strip()}%"
        cond = or_(
            ERPVendor.name.ilike(pat),
            ERPVendor.email.ilike(pat),
            ERPVendor.vendor_code.ilike(pat),
            ERPVendor.category.ilike(pat),
        )
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (
        await session.execute(
            stmt.order_by(ERPVendor.created_at.desc()).limit(limit).offset(offset)
        )
    ).scalars().all()
    return list(rows), total


async def create_vendor(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: ERPVendorCreate,
    ip_address: str,
) -> ERPVendor:
    code = (payload.vendor_code or _gen_code("VND")).strip().upper()
    existing = (
        await session.execute(
            select(ERPVendor).where(
                ERPVendor.organization_id == tenant.organization_id,
                ERPVendor.vendor_code == code,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError(f"Vendor code '{code}' already exists.")

    vendor = ERPVendor(
        organization_id=tenant.organization_id,
        vendor_code=code,
        name=payload.name.strip(),
        email=payload.email.strip().lower(),
        phone=payload.phone.strip(),
        category=payload.category.strip(),
        payment_terms=payload.payment_terms.strip(),
        notes=payload.notes.strip(),
    )
    session.add(vendor)
    await session.flush()
    await record_audit_event(
        session,
        action="erp.vendor.create",
        entity_type="erp_vendor",
        entity_id=str(vendor.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"vendor_code": code},
    )
    await session.commit()
    await session.refresh(vendor)
    return vendor


async def update_vendor(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    vendor_id: uuid.UUID,
    payload: ERPVendorUpdate,
    ip_address: str,
) -> ERPVendor:
    repo = TenantScopedRepository(session, ERPVendor)
    vendor = await repo.get_by_id(tenant, vendor_id)
    if vendor is None:
        raise NotFoundError("Vendor was not found.")
    for field in ("name", "phone", "category", "payment_terms", "status", "notes"):
        val = getattr(payload, field)
        if val is not None:
            setattr(vendor, field, val.strip() if isinstance(val, str) else val)
    if payload.email is not None:
        vendor.email = payload.email.strip().lower()

    await record_audit_event(
        session,
        action="erp.vendor.update",
        entity_type="erp_vendor",
        entity_id=str(vendor.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
    )
    await session.commit()
    await session.refresh(vendor)
    return vendor


# ---- Sales & Purchase Operational Records ----


def _to_sale_read(s: ERPSaleRecord) -> ERPSaleRead:
    return ERPSaleRead(
        id=s.id,
        organization_id=s.organization_id,
        reference_number=s.reference_number,
        customer_id=s.customer_id,
        customer_name=s.customer.name,
        product_id=s.product_id,
        product_name=s.product.name if s.product else None,
        department_id=s.department_id,
        quantity=s.quantity,
        unit_price=s.unit_price,
        total_amount=s.total_amount,
        sale_date=s.sale_date,
        status=s.status,
        financial_status=s.financial_status,
        notes=s.notes,
        created_at=s.created_at,
    )


def _to_purchase_read(p: ERPPurchaseRecord) -> ERPPurchaseRead:
    return ERPPurchaseRead(
        id=p.id,
        organization_id=p.organization_id,
        reference_number=p.reference_number,
        vendor_id=p.vendor_id,
        vendor_name=p.vendor.name,
        product_id=p.product_id,
        product_name=p.product.name if p.product else None,
        department_id=p.department_id,
        quantity=p.quantity,
        unit_cost=p.unit_cost,
        total_amount=p.total_amount,
        purchase_date=p.purchase_date,
        status=p.status,
        financial_status=p.financial_status,
        notes=p.notes,
        created_at=p.created_at,
    )


async def list_sales(
    session: AsyncSession, *, tenant: TenantContext, limit: int = 50, offset: int = 0
) -> tuple[list[ERPSaleRead], int]:
    stmt = (
        select(ERPSaleRecord)
        .where(ERPSaleRecord.organization_id == tenant.organization_id)
        .options(selectinload(ERPSaleRecord.customer), selectinload(ERPSaleRecord.product))
    )
    total = int(
        (
            await session.execute(
                select(func.count(ERPSaleRecord.id)).where(
                    ERPSaleRecord.organization_id == tenant.organization_id
                )
            )
        ).scalar_one()
    )
    rows = (
        await session.execute(
            stmt.order_by(ERPSaleRecord.sale_date.desc(), ERPSaleRecord.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
    ).scalars().all()
    return [_to_sale_read(r) for r in rows], total


async def create_sale(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: ERPSaleCreate,
    ip_address: str,
) -> ERPSaleRead:
    cust_repo = TenantScopedRepository(session, ERPCustomer)
    customer = await cust_repo.get_by_id(tenant, payload.customer_id)
    if customer is None:
        raise ValidationError("Customer does not belong to this organization.")

    product: ERPProduct | None = None
    if payload.product_id is not None:
        product = await TenantScopedRepository(session, ERPProduct).get_by_id(
            tenant, payload.product_id
        )
        if product is None:
            raise ValidationError("Product does not belong to this organization.")

    if payload.department_id is not None:
        dept = await TenantScopedRepository(session, ERPDepartment).get_by_id(
            tenant, payload.department_id
        )
        if dept is None:
            raise ValidationError("Department does not belong to this organization.")

    ref = (payload.reference_number or _gen_code("SAL")).strip().upper()
    dup = (
        await session.execute(
            select(ERPSaleRecord).where(
                ERPSaleRecord.organization_id == tenant.organization_id,
                ERPSaleRecord.reference_number == ref,
            )
        )
    ).scalar_one_or_none()
    if dup is not None:
        raise ConflictError(f"Sale reference '{ref}' already exists.")

    qty = _qty(payload.quantity)
    unit_price = _money(payload.unit_price)
    total_amount = _money(qty * unit_price)

    if payload.status == "confirmed" and product is not None and product.track_inventory:
        if product.stock_quantity < qty:
            raise ConflictError(
                f"Insufficient stock for SKU '{product.sku}' "
                f"(available: {product.stock_quantity}, requested: {qty})."
            )
        product.stock_quantity = _qty(product.stock_quantity - qty)

    sale = ERPSaleRecord(
        organization_id=tenant.organization_id,
        reference_number=ref,
        customer_id=customer.id,
        product_id=product.id if product else None,
        department_id=payload.department_id,
        quantity=qty,
        unit_price=unit_price,
        total_amount=total_amount,
        sale_date=payload.sale_date,
        status=payload.status,
        financial_status="unbilled",
        notes=payload.notes.strip(),
        created_by_user_id=tenant.user_id,
    )
    session.add(sale)
    await session.flush()

    if payload.status == "confirmed" and product is not None and product.track_inventory:
        session.add(
            ERPInventoryMovement(
                organization_id=tenant.organization_id,
                product_id=product.id,
                movement_type="out",
                quantity_delta=-qty,
                reference_type="erp_sale",
                reference_id=str(sale.id),
                notes=f"Sale {ref}",
                actor_user_id=tenant.user_id,
            )
        )

    await record_audit_event(
        session,
        action="erp.sale.create",
        entity_type="erp_sale",
        entity_id=str(sale.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"reference_number": ref, "total_amount": str(total_amount)},
    )
    await session.commit()

    loaded = (
        await session.execute(
            select(ERPSaleRecord)
            .where(ERPSaleRecord.id == sale.id)
            .options(selectinload(ERPSaleRecord.customer), selectinload(ERPSaleRecord.product))
        )
    ).scalar_one()
    return _to_sale_read(loaded)


async def list_purchases(
    session: AsyncSession, *, tenant: TenantContext, limit: int = 50, offset: int = 0
) -> tuple[list[ERPPurchaseRead], int]:
    stmt = (
        select(ERPPurchaseRecord)
        .where(ERPPurchaseRecord.organization_id == tenant.organization_id)
        .options(selectinload(ERPPurchaseRecord.vendor), selectinload(ERPPurchaseRecord.product))
    )
    total = int(
        (
            await session.execute(
                select(func.count(ERPPurchaseRecord.id)).where(
                    ERPPurchaseRecord.organization_id == tenant.organization_id
                )
            )
        ).scalar_one()
    )
    rows = (
        await session.execute(
            stmt.order_by(
                ERPPurchaseRecord.purchase_date.desc(), ERPPurchaseRecord.created_at.desc()
            )
            .limit(limit)
            .offset(offset)
        )
    ).scalars().all()
    return [_to_purchase_read(r) for r in rows], total


async def create_purchase(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: ERPPurchaseCreate,
    ip_address: str,
) -> ERPPurchaseRead:
    vendor = await TenantScopedRepository(session, ERPVendor).get_by_id(
        tenant, payload.vendor_id
    )
    if vendor is None:
        raise ValidationError("Vendor does not belong to this organization.")

    product: ERPProduct | None = None
    if payload.product_id is not None:
        product = await TenantScopedRepository(session, ERPProduct).get_by_id(
            tenant, payload.product_id
        )
        if product is None:
            raise ValidationError("Product does not belong to this organization.")

    if payload.department_id is not None:
        dept = await TenantScopedRepository(session, ERPDepartment).get_by_id(
            tenant, payload.department_id
        )
        if dept is None:
            raise ValidationError("Department does not belong to this organization.")

    ref = (payload.reference_number or _gen_code("PUR")).strip().upper()
    dup = (
        await session.execute(
            select(ERPPurchaseRecord).where(
                ERPPurchaseRecord.organization_id == tenant.organization_id,
                ERPPurchaseRecord.reference_number == ref,
            )
        )
    ).scalar_one_or_none()
    if dup is not None:
        raise ConflictError(f"Purchase reference '{ref}' already exists.")

    qty = _qty(payload.quantity)
    unit_cost = _money(payload.unit_cost)
    total_amount = _money(qty * unit_cost)

    if payload.status == "received" and product is not None and product.track_inventory:
        product.stock_quantity = _qty(product.stock_quantity + qty)

    purchase = ERPPurchaseRecord(
        organization_id=tenant.organization_id,
        reference_number=ref,
        vendor_id=vendor.id,
        product_id=product.id if product else None,
        department_id=payload.department_id,
        quantity=qty,
        unit_cost=unit_cost,
        total_amount=total_amount,
        purchase_date=payload.purchase_date,
        status=payload.status,
        financial_status="unrecorded",
        notes=payload.notes.strip(),
        created_by_user_id=tenant.user_id,
    )
    session.add(purchase)
    await session.flush()

    if payload.status == "received" and product is not None and product.track_inventory:
        session.add(
            ERPInventoryMovement(
                organization_id=tenant.organization_id,
                product_id=product.id,
                movement_type="in",
                quantity_delta=qty,
                reference_type="erp_purchase",
                reference_id=str(purchase.id),
                notes=f"Purchase {ref}",
                actor_user_id=tenant.user_id,
            )
        )

    await record_audit_event(
        session,
        action="erp.purchase.create",
        entity_type="erp_purchase",
        entity_id=str(purchase.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"reference_number": ref, "total_amount": str(total_amount)},
    )
    await session.commit()

    loaded = (
        await session.execute(
            select(ERPPurchaseRecord)
            .where(ERPPurchaseRecord.id == purchase.id)
            .options(
                selectinload(ERPPurchaseRecord.vendor),
                selectinload(ERPPurchaseRecord.product),
            )
        )
    ).scalar_one()
    return _to_purchase_read(loaded)


async def get_erp_summary(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    date_from: date | None = None,
    date_to: date | None = None,
) -> ERPOverviewSummary:
    org_id = tenant.organization_id
    products_count = int(
        (
            await session.execute(
                select(func.count(ERPProduct.id)).where(ERPProduct.organization_id == org_id)
            )
        ).scalar_one()
    )
    customers_count = int(
        (
            await session.execute(
                select(func.count(ERPCustomer.id)).where(ERPCustomer.organization_id == org_id)
            )
        ).scalar_one()
    )
    vendors_count = int(
        (
            await session.execute(
                select(func.count(ERPVendor.id)).where(ERPVendor.organization_id == org_id)
            )
        ).scalar_one()
    )
    sale_filters = [
        ERPSaleRecord.organization_id == org_id,
        ERPSaleRecord.status != "cancelled",
    ]
    if date_from is not None:
        sale_filters.append(ERPSaleRecord.sale_date >= date_from)
    if date_to is not None:
        sale_filters.append(ERPSaleRecord.sale_date <= date_to)
    sales_rows = (
        await session.execute(select(ERPSaleRecord.total_amount).where(*sale_filters))
    ).scalars().all()

    purchase_filters = [
        ERPPurchaseRecord.organization_id == org_id,
        ERPPurchaseRecord.status != "cancelled",
    ]
    if date_from is not None:
        purchase_filters.append(ERPPurchaseRecord.purchase_date >= date_from)
    if date_to is not None:
        purchase_filters.append(ERPPurchaseRecord.purchase_date <= date_to)
    purchase_rows = (
        await session.execute(
            select(ERPPurchaseRecord.total_amount).where(*purchase_filters)
        )
    ).scalars().all()

    return ERPOverviewSummary(
        products_count=products_count,
        customers_count=customers_count,
        vendors_count=vendors_count,
        sales_count=len(sales_rows),
        sales_total=_money(sum(sales_rows, Decimal("0.00"))),
        purchases_count=len(purchase_rows),
        purchases_total=_money(sum(purchase_rows, Decimal("0.00"))),
    )
