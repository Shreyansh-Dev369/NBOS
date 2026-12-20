"""ERP Core service: products, inventory movements, customers, vendors, sales, and purchases."""

from __future__ import annotations

import secrets
import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.core.errors import ConflictError, NotFoundError, ValidationError
from nbos.db.models import (
    CRMCompany,
    CRMContact,
    CRMDeal,
    CRMInteraction,
    ERPCustomer,
    ERPDepartment,
    ERPInventoryMovement,
    ERPProduct,
    ERPPurchaseRecord,
    ERPSaleRecord,
    ERPVendor,
    FinanceInvoice,
    FinancePayment,
    Membership,
)
from nbos.db.repository import TenantContext, TenantScopedRepository
from nbos.schemas.crm import CRMInteractionRead
from nbos.schemas.erp import (
    ERPCustomerCreate,
    ERPCustomerDetailRead,
    ERPCustomerLinkedContactRead,
    ERPCustomerLinkedDealRead,
    ERPCustomerLinkedInvoiceRead,
    ERPCustomerLinkedPaymentRead,
    ERPCustomerUpdate,
    ERPDepartmentCreate,
    ERPInventoryMovementRead,
    ERPLinkedProjectRead,
    ERPOverviewSummary,
    ERPProductCreate,
    ERPProductDetailRead,
    ERPProductRead,
    ERPProductUpdate,
    ERPPurchaseCreate,
    ERPPurchaseRead,
    ERPPurchaseUpdate,
    ERPSaleCreate,
    ERPSaleDetailRead,
    ERPSaleRead,
    ERPSaleUpdate,
    ERPStockAdjustmentCreate,
    ERPVendorCreate,
    ERPVendorDetailRead,
    ERPVendorRead,
    ERPVendorUpdate,
)
from nbos.services._helpers import (
    escape_like,
    money,
    normalize_optional_email,
    normalize_optional_phone,
    qty,
)
from nbos.services.audit_service import record_audit_event
from nbos.services.project_service import list_projects


def _gen_code(prefix: str) -> str:
    return f"{prefix}-{secrets.token_hex(3).upper()}"


def can_view_product_cost(tenant: TenantContext) -> bool:
    return (
        "erp_core.write" in tenant.permissions
        or "finance.read" in tenant.permissions
    )


def to_product_read(p: ERPProduct, *, include_cost: bool) -> ERPProductRead:
    return ERPProductRead(
        id=p.id,
        organization_id=p.organization_id,
        sku=p.sku,
        name=p.name,
        item_type=p.item_type,
        category=p.category,
        unit=p.unit,
        description=p.description,
        unit_price=p.unit_price,
        cost_price=p.cost_price if include_cost else None,
        currency=p.currency,
        track_inventory=p.track_inventory,
        stock_quantity=p.stock_quantity,
        is_active=p.is_active,
        created_at=p.created_at,
        updated_at=p.updated_at,
    )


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
    category: str | None = None,
    is_active: bool | None = None,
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
    if category and category.strip():
        filters.append(func.lower(ERPProduct.category) == category.strip().lower())
    if is_active is not None:
        filters.append(ERPProduct.is_active.is_(is_active))
    if search and search.strip():
        pat = f"%{escape_like(search.strip())}%"
        filters.append(
            or_(
                ERPProduct.sku.ilike(pat, escape="\\"),
                ERPProduct.name.ilike(pat, escape="\\"),
                ERPProduct.category.ilike(pat, escape="\\"),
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

    initial_stock = qty(payload.stock_quantity) if payload.track_inventory else Decimal("0.000")
    product = ERPProduct(
        organization_id=tenant.organization_id,
        sku=sku,
        name=payload.name.strip(),
        item_type=payload.item_type,
        category=payload.category.strip(),
        unit=payload.unit.strip(),
        description=payload.description.strip(),
        unit_price=money(payload.unit_price),
        cost_price=money(payload.cost_price) if payload.cost_price is not None else None,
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


async def get_product_detail(
    session: AsyncSession, *, tenant: TenantContext, product_id: uuid.UUID
) -> ERPProductDetailRead:
    product = await TenantScopedRepository(session, ERPProduct).get_by_id(tenant, product_id)
    if product is None:
        raise NotFoundError("Product or service was not found.")
    movements = await list_inventory_movements(session, tenant=tenant, product_id=product_id)
    recent_sales = (
        await session.execute(
            select(ERPSaleRecord)
            .where(
                ERPSaleRecord.organization_id == tenant.organization_id,
                ERPSaleRecord.product_id == product_id,
            )
            .options(selectinload(ERPSaleRecord.customer), selectinload(ERPSaleRecord.product))
            .order_by(ERPSaleRecord.sale_date.desc(), ERPSaleRecord.created_at.desc())
            .limit(20)
        )
    ).scalars().all()
    base = to_product_read(product, include_cost=can_view_product_cost(tenant))
    return ERPProductDetailRead(
        **base.model_dump(),
        movements=[
            ERPInventoryMovementRead.model_validate(m, from_attributes=True)
            for m in movements
        ],
        recent_sales=[_to_sale_read(s) for s in recent_sales],
    )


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
    if payload.unit is not None:
        product.unit = payload.unit.strip()
    if payload.description is not None:
        product.description = payload.description.strip()
    if payload.unit_price is not None:
        product.unit_price = money(payload.unit_price)
    if "cost_price" in payload.model_fields_set:
        product.cost_price = (
            money(payload.cost_price) if payload.cost_price is not None else None
        )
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
    product = (
        await session.execute(
            select(ERPProduct)
            .where(
                ERPProduct.id == product_id,
                ERPProduct.organization_id == tenant.organization_id,
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if product is None:
        raise NotFoundError("Product was not found.")
    if not product.track_inventory:
        raise ValidationError("Inventory tracking is not enabled for this item.")

    delta = qty(payload.quantity_delta)
    if delta == Decimal("0.000"):
        raise ValidationError("Stock adjustment delta cannot be zero.")

    next_qty = qty(product.stock_quantity + delta)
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
    status: str | None = None,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[ERPCustomer], int]:
    stmt = select(ERPCustomer).where(ERPCustomer.organization_id == tenant.organization_id)
    count_stmt = select(func.count(ERPCustomer.id)).where(
        ERPCustomer.organization_id == tenant.organization_id
    )
    filters = []
    if status:
        filters.append(ERPCustomer.status == status)
    if search and search.strip():
        pat = f"%{escape_like(search.strip())}%"
        filters.append(
            or_(
                ERPCustomer.name.ilike(pat, escape="\\"),
                ERPCustomer.email.ilike(pat, escape="\\"),
                ERPCustomer.company_name.ilike(pat, escape="\\"),
                ERPCustomer.customer_code.ilike(pat, escape="\\"),
            )
        )
    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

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

    clean_email = normalize_optional_email(payload.email)
    clean_phone = normalize_optional_phone(payload.phone)
    if clean_email:
        email_dup = (
            await session.execute(
                select(ERPCustomer).where(
                    ERPCustomer.organization_id == tenant.organization_id,
                    func.lower(ERPCustomer.email) == clean_email,
                )
            )
        ).scalar_one_or_none()
        if email_dup is not None:
            raise ConflictError(
                f"Customer with email '{clean_email}' already exists ({email_dup.customer_code})."
            )

    customer = ERPCustomer(
        organization_id=tenant.organization_id,
        customer_code=code,
        name=payload.name.strip(),
        email=clean_email,
        phone=clean_phone,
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


async def get_customer_detail(
    session: AsyncSession, *, tenant: TenantContext, customer_id: uuid.UUID
) -> ERPCustomerDetailRead:
    customer = await TenantScopedRepository(session, ERPCustomer).get_by_id(
        tenant, customer_id
    )
    if customer is None:
        raise NotFoundError("Customer was not found.")

    sale_rows = (
        await session.execute(
            select(ERPSaleRecord)
            .where(
                ERPSaleRecord.organization_id == tenant.organization_id,
                ERPSaleRecord.customer_id == customer.id,
            )
            .options(selectinload(ERPSaleRecord.customer), selectinload(ERPSaleRecord.product))
            .order_by(ERPSaleRecord.sale_date.desc(), ERPSaleRecord.created_at.desc())
        )
    ).scalars().all()
    total_sales = money(
        sum((s.total_amount for s in sale_rows if s.status != "cancelled"), Decimal("0.00"))
    )

    invoices_out: list[ERPCustomerLinkedInvoiceRead] = []
    payments_out: list[ERPCustomerLinkedPaymentRead] = []
    total_invoiced: Decimal | None = None
    total_paid: Decimal | None = None
    outstanding_balance: Decimal | None = None

    if "finance" in tenant.enabled_modules and "finance.read" in tenant.permissions:
        inv_rows = (
            await session.execute(
                select(FinanceInvoice)
                .where(
                    FinanceInvoice.organization_id == tenant.organization_id,
                    FinanceInvoice.customer_id == customer.id,
                )
                .options(selectinload(FinanceInvoice.payments))
                .order_by(FinanceInvoice.issue_date.desc(), FinanceInvoice.created_at.desc())
            )
        ).scalars().all()
        active_invs = [i for i in inv_rows if i.status not in {"draft", "void"}]
        total_invoiced = money(sum((i.total_amount for i in active_invs), Decimal("0.00")))
        total_paid = money(sum((i.amount_paid for i in active_invs), Decimal("0.00")))
        outstanding_balance = money(
            sum((i.balance_due for i in active_invs), Decimal("0.00"))
        )
        invoices_out = [
            ERPCustomerLinkedInvoiceRead(
                id=i.id,
                invoice_number=i.invoice_number,
                issue_date=i.issue_date,
                due_date=i.due_date,
                currency=i.currency,
                status=i.status,
                total_amount=i.total_amount,
                amount_paid=i.amount_paid,
                balance_due=i.balance_due,
            )
            for i in inv_rows
        ]
        pay_rows = (
            await session.execute(
                select(FinancePayment, FinanceInvoice.invoice_number, FinanceInvoice.currency)
                .join(FinanceInvoice, FinanceInvoice.id == FinancePayment.invoice_id)
                .where(
                    FinancePayment.organization_id == tenant.organization_id,
                    FinanceInvoice.customer_id == customer.id,
                )
                .order_by(FinancePayment.payment_date.desc(), FinancePayment.created_at.desc())
            )
        ).all()
        payments_out = [
            ERPCustomerLinkedPaymentRead(
                id=p.id,
                invoice_id=p.invoice_id,
                invoice_number=inv_num,
                amount=p.amount,
                currency=inv_curr,
                payment_date=p.payment_date,
                method=p.method,
                reference=p.reference,
            )
            for p, inv_num, inv_curr in pay_rows
        ]

    contacts_out: list[ERPCustomerLinkedContactRead] = []
    deals_out: list[ERPCustomerLinkedDealRead] = []
    interactions_out: list[CRMInteractionRead] = []

    if "crm" in tenant.enabled_modules and "crm.read" in tenant.permissions:
        c_rows = (
            await session.execute(
                select(CRMContact)
                .where(
                    CRMContact.organization_id == tenant.organization_id,
                    CRMContact.erp_customer_id == customer.id,
                )
                .options(selectinload(CRMContact.company))
                .order_by(CRMContact.created_at.desc())
            )
        ).scalars().all()
        contact_ids = [c.id for c in c_rows]
        company_ids = list({c.company_id for c in c_rows if c.company_id is not None})

        extra_companies = (
            await session.execute(
                select(CRMCompany.id).where(
                    CRMCompany.organization_id == tenant.organization_id,
                    CRMCompany.erp_customer_id == customer.id,
                )
            )
        ).scalars().all()
        for cid in extra_companies:
            if cid not in company_ids:
                company_ids.append(cid)

        contacts_out = [
            ERPCustomerLinkedContactRead(
                id=c.id,
                full_name=f"{c.first_name} {c.last_name}".strip(),
                email=c.email,
                phone=c.phone,
                job_title=c.job_title,
                company_id=c.company_id,
                company_name=c.company.name if c.company else None,
            )
            for c in c_rows
        ]

        deal_conditions = [CRMDeal.erp_customer_id == customer.id]
        if contact_ids:
            deal_conditions.append(CRMDeal.contact_id.in_(contact_ids))
        if company_ids:
            deal_conditions.append(CRMDeal.company_id.in_(company_ids))
        d_rows = (
            await session.execute(
                select(CRMDeal)
                .where(
                    CRMDeal.organization_id == tenant.organization_id,
                    or_(*deal_conditions),
                )
                .options(selectinload(CRMDeal.stage))
                .order_by(CRMDeal.created_at.desc())
            )
        ).scalars().all()
        deals_out = [
            ERPCustomerLinkedDealRead(
                id=d.id,
                title=d.title,
                stage_name=d.stage.name,
                status=d.status,
                value_amount=d.value_amount,
                currency=d.currency,
            )
            for d in d_rows
        ]

        deal_ids = [d.id for d in d_rows]
        entity_filters = []
        if contact_ids:
            entity_filters.append(
                (CRMInteraction.entity_type == "contact")
                & (CRMInteraction.entity_id.in_(contact_ids))
            )
        if company_ids:
            entity_filters.append(
                (CRMInteraction.entity_type == "company")
                & (CRMInteraction.entity_id.in_(company_ids))
            )
        if deal_ids:
            entity_filters.append(
                (CRMInteraction.entity_type == "deal")
                & (CRMInteraction.entity_id.in_(deal_ids))
            )
        if entity_filters:
            inter_rows = (
                await session.execute(
                    select(CRMInteraction)
                    .where(
                        CRMInteraction.organization_id == tenant.organization_id,
                        or_(*entity_filters),
                    )
                    .options(selectinload(CRMInteraction.actor))
                    .order_by(CRMInteraction.occurred_at.desc())
                    .limit(20)
                )
            ).scalars().all()
            interactions_out = [
                CRMInteractionRead(
                    id=i.id,
                    entity_type=i.entity_type,
                    entity_id=i.entity_id,
                    interaction_type=i.interaction_type,
                    subject=i.subject,
                    body=i.body,
                    actor_user_id=i.actor_user_id,
                    actor_name=i.actor.full_name if i.actor else "System",
                    occurred_at=i.occurred_at,
                )
                for i in inter_rows
            ]

    projects_out: list[ERPLinkedProjectRead] = []
    if "projects" in tenant.enabled_modules and "projects.read" in tenant.permissions:
        proj_rows, _ = await list_projects(
            session,
            tenant=tenant,
            customer_id=customer.id,
            limit=25,
            offset=0,
        )
        projects_out = [
            ERPLinkedProjectRead(
                id=p.id,
                code=p.code,
                name=p.name,
                status=p.status,
                priority=p.priority,
                progress_percent=p.progress_percent,
                target_end_date=p.target_end_date,
            )
            for p in proj_rows
        ]

    return ERPCustomerDetailRead(
        id=customer.id,
        organization_id=customer.organization_id,
        customer_code=customer.customer_code,
        name=customer.name,
        email=customer.email,
        phone=customer.phone,
        company_name=customer.company_name,
        billing_address=customer.billing_address,
        tax_id=customer.tax_id,
        status=customer.status,
        notes=customer.notes,
        created_at=customer.created_at,
        updated_at=customer.updated_at,
        sales=[_to_sale_read(s) for s in sale_rows],
        total_sales_amount=total_sales,
        invoices=invoices_out,
        payments=payments_out,
        total_invoiced=total_invoiced,
        total_paid=total_paid,
        outstanding_balance=outstanding_balance,
        crm_contacts=contacts_out,
        crm_deals=deals_out,
        crm_interactions=interactions_out,
        projects=projects_out,
    )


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

    if payload.email is not None:
        clean_email = normalize_optional_email(payload.email)
        if clean_email and clean_email != customer.email:
            email_dup = (
                await session.execute(
                    select(ERPCustomer).where(
                        ERPCustomer.organization_id == tenant.organization_id,
                        func.lower(ERPCustomer.email) == clean_email,
                        ERPCustomer.id != customer.id,
                    )
                )
            ).scalar_one_or_none()
            if email_dup is not None:
                raise ConflictError(
                    f"Customer with email '{clean_email}' already exists."
                )
        customer.email = clean_email
    if payload.phone is not None:
        customer.phone = normalize_optional_phone(payload.phone)

    for field in (
        "name",
        "company_name",
        "billing_address",
        "tax_id",
        "status",
        "notes",
    ):
        val = getattr(payload, field)
        if val is not None:
            setattr(customer, field, val.strip() if isinstance(val, str) else val)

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
    status: str | None = None,
    category: str | None = None,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[ERPVendor], int]:
    stmt = select(ERPVendor).where(ERPVendor.organization_id == tenant.organization_id)
    count_stmt = select(func.count(ERPVendor.id)).where(
        ERPVendor.organization_id == tenant.organization_id
    )
    filters = []
    if status:
        filters.append(ERPVendor.status == status)
    if category and category.strip():
        filters.append(func.lower(ERPVendor.category) == category.strip().lower())
    if search and search.strip():
        pat = f"%{escape_like(search.strip())}%"
        filters.append(
            or_(
                ERPVendor.name.ilike(pat, escape="\\"),
                ERPVendor.email.ilike(pat, escape="\\"),
                ERPVendor.vendor_code.ilike(pat, escape="\\"),
                ERPVendor.category.ilike(pat, escape="\\"),
            )
        )
    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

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
        email=normalize_optional_email(payload.email),
        phone=normalize_optional_phone(payload.phone),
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


async def get_vendor_detail(
    session: AsyncSession, *, tenant: TenantContext, vendor_id: uuid.UUID
) -> ERPVendorDetailRead:
    vendor = await TenantScopedRepository(session, ERPVendor).get_by_id(tenant, vendor_id)
    if vendor is None:
        raise NotFoundError("Vendor was not found.")
    purchases = (
        await session.execute(
            select(ERPPurchaseRecord)
            .where(
                ERPPurchaseRecord.organization_id == tenant.organization_id,
                ERPPurchaseRecord.vendor_id == vendor.id,
            )
            .options(
                selectinload(ERPPurchaseRecord.vendor),
                selectinload(ERPPurchaseRecord.product),
            )
            .order_by(ERPPurchaseRecord.purchase_date.desc(), ERPPurchaseRecord.created_at.desc())
        )
    ).scalars().all()
    base = ERPVendorRead.model_validate(vendor, from_attributes=True)
    return ERPVendorDetailRead(
        **base.model_dump(),
        purchases=[_to_purchase_read(p) for p in purchases],
    )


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
    for field in ("name", "category", "payment_terms", "status", "notes"):
        val = getattr(payload, field)
        if val is not None:
            setattr(vendor, field, val.strip() if isinstance(val, str) else val)
    if payload.email is not None:
        vendor.email = normalize_optional_email(payload.email)
    if payload.phone is not None:
        vendor.phone = normalize_optional_phone(payload.phone)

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
    session: AsyncSession,
    *,
    tenant: TenantContext,
    status: str | None = None,
    customer_id: uuid.UUID | None = None,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[ERPSaleRead], int]:
    stmt = (
        select(ERPSaleRecord)
        .where(ERPSaleRecord.organization_id == tenant.organization_id)
        .options(selectinload(ERPSaleRecord.customer), selectinload(ERPSaleRecord.product))
    )
    count_stmt = select(func.count(ERPSaleRecord.id)).where(
        ERPSaleRecord.organization_id == tenant.organization_id
    )
    filters = []
    if status:
        filters.append(ERPSaleRecord.status == status)
    if customer_id is not None:
        filters.append(ERPSaleRecord.customer_id == customer_id)
    if search and search.strip():
        pat = f"%{escape_like(search.strip())}%"
        filters.append(ERPSaleRecord.reference_number.ilike(pat, escape="\\"))
    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)
    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (
        await session.execute(
            stmt.order_by(ERPSaleRecord.sale_date.desc(), ERPSaleRecord.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
    ).scalars().all()
    return [_to_sale_read(r) for r in rows], total


async def get_sale_detail(
    session: AsyncSession, *, tenant: TenantContext, sale_id: uuid.UUID
) -> ERPSaleRead:
    sale = (
        await session.execute(
            select(ERPSaleRecord)
            .where(
                ERPSaleRecord.id == sale_id,
                ERPSaleRecord.organization_id == tenant.organization_id,
            )
            .options(selectinload(ERPSaleRecord.customer), selectinload(ERPSaleRecord.product))
        )
    ).scalar_one_or_none()
    if sale is None:
        raise NotFoundError("Sales record was not found.")
    return _to_sale_read(sale)


async def get_sale_detail_with_projects(
    session: AsyncSession, *, tenant: TenantContext, sale_id: uuid.UUID
) -> ERPSaleDetailRead:
    sale_read = await get_sale_detail(session, tenant=tenant, sale_id=sale_id)
    linked_projects: list[ERPLinkedProjectRead] = []
    if "projects" in tenant.enabled_modules and "projects.read" in tenant.permissions:
        proj_rows, _ = await list_projects(
            session,
            tenant=tenant,
            erp_sale_id=sale_id,
            limit=25,
            offset=0,
        )
        linked_projects = [
            ERPLinkedProjectRead(
                id=p.id,
                code=p.code,
                name=p.name,
                status=p.status,
                priority=p.priority,
                progress_percent=p.progress_percent,
                target_end_date=p.target_end_date,
            )
            for p in proj_rows
        ]
    return ERPSaleDetailRead(
        **sale_read.model_dump(),
        linked_projects=linked_projects,
    )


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
        product = (
            await session.execute(
                select(ERPProduct)
                .where(
                    ERPProduct.id == payload.product_id,
                    ERPProduct.organization_id == tenant.organization_id,
                )
                .with_for_update()
            )
        ).scalar_one_or_none()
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

    q_val = qty(payload.quantity)
    unit_price = money(payload.unit_price)
    total_amount = money(q_val * unit_price)

    if payload.status == "confirmed" and product is not None and product.track_inventory:
        if product.stock_quantity < q_val:
            raise ConflictError(
                f"Insufficient stock for SKU '{product.sku}' "
                f"(available: {product.stock_quantity}, requested: {q_val})."
            )
        product.stock_quantity = qty(product.stock_quantity - q_val)

    sale = ERPSaleRecord(
        organization_id=tenant.organization_id,
        reference_number=ref,
        customer_id=customer.id,
        product_id=product.id if product else None,
        department_id=payload.department_id,
        quantity=q_val,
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
                quantity_delta=-q_val,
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

    return await get_sale_detail(session, tenant=tenant, sale_id=sale.id)


_VALID_SALE_TRANSITIONS: dict[str, set[str]] = {
    "draft": {"confirmed", "cancelled"},
    "confirmed": {"fulfilled", "cancelled"},
    "fulfilled": set(),
    "cancelled": set(),
}


async def update_sale(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    sale_id: uuid.UUID,
    payload: ERPSaleUpdate,
    ip_address: str,
) -> ERPSaleRead:
    sale = (
        await session.execute(
            select(ERPSaleRecord)
            .where(
                ERPSaleRecord.id == sale_id,
                ERPSaleRecord.organization_id == tenant.organization_id,
            )
            .options(selectinload(ERPSaleRecord.product))
        )
    ).scalar_one_or_none()
    if sale is None:
        raise NotFoundError("Sales record was not found.")

    if payload.notes is not None:
        sale.notes = payload.notes.strip()

    if payload.status is not None and payload.status != sale.status:
        allowed = _VALID_SALE_TRANSITIONS.get(sale.status, set())
        if payload.status not in allowed:
            raise ConflictError(
                f"Invalid sale transition '{sale.status}' -> '{payload.status}'."
            )
        if payload.status == "cancelled" and sale.financial_status in {"invoiced", "paid"}:
            raise ConflictError(
                "Sales linked to an issued or paid invoice cannot be cancelled."
            )

        if (
            sale.status == "draft"
            and payload.status == "confirmed"
            and sale.product_id is not None
        ):
            locked_prod = (
                await session.execute(
                    select(ERPProduct)
                    .where(
                        ERPProduct.id == sale.product_id,
                        ERPProduct.organization_id == tenant.organization_id,
                    )
                    .with_for_update()
                )
            ).scalar_one_or_none()
            if locked_prod is not None and locked_prod.track_inventory:
                if locked_prod.stock_quantity < sale.quantity:
                    raise ConflictError(
                        f"Insufficient stock for SKU '{locked_prod.sku}' "
                        f"(available: {locked_prod.stock_quantity}, requested: {sale.quantity})."
                    )
                locked_prod.stock_quantity = qty(locked_prod.stock_quantity - sale.quantity)
                session.add(
                    ERPInventoryMovement(
                        organization_id=tenant.organization_id,
                        product_id=locked_prod.id,
                        movement_type="out",
                        quantity_delta=-sale.quantity,
                        reference_type="erp_sale",
                        reference_id=str(sale.id),
                        notes=f"Confirmed sale {sale.reference_number}",
                        actor_user_id=tenant.user_id,
                    )
                )
        elif (
            sale.status == "confirmed"
            and payload.status == "cancelled"
            and sale.product_id is not None
        ):
            locked_prod = (
                await session.execute(
                    select(ERPProduct)
                    .where(
                        ERPProduct.id == sale.product_id,
                        ERPProduct.organization_id == tenant.organization_id,
                    )
                    .with_for_update()
                )
            ).scalar_one_or_none()
            if locked_prod is not None and locked_prod.track_inventory:
                locked_prod.stock_quantity = qty(locked_prod.stock_quantity + sale.quantity)
                session.add(
                    ERPInventoryMovement(
                        organization_id=tenant.organization_id,
                        product_id=locked_prod.id,
                        movement_type="in",
                        quantity_delta=sale.quantity,
                        reference_type="erp_sale_cancel",
                        reference_id=str(sale.id),
                        notes=f"Restocked cancelled sale {sale.reference_number}",
                        actor_user_id=tenant.user_id,
                    )
                )
        sale.status = payload.status

    await record_audit_event(
        session,
        action="erp.sale.update",
        entity_type="erp_sale",
        entity_id=str(sale.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"status": sale.status},
    )
    await session.commit()
    return await get_sale_detail(session, tenant=tenant, sale_id=sale.id)


async def list_purchases(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    status: str | None = None,
    vendor_id: uuid.UUID | None = None,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[ERPPurchaseRead], int]:
    stmt = (
        select(ERPPurchaseRecord)
        .where(ERPPurchaseRecord.organization_id == tenant.organization_id)
        .options(selectinload(ERPPurchaseRecord.vendor), selectinload(ERPPurchaseRecord.product))
    )
    count_stmt = select(func.count(ERPPurchaseRecord.id)).where(
        ERPPurchaseRecord.organization_id == tenant.organization_id
    )
    filters = []
    if status:
        filters.append(ERPPurchaseRecord.status == status)
    if vendor_id is not None:
        filters.append(ERPPurchaseRecord.vendor_id == vendor_id)
    if search and search.strip():
        pat = f"%{escape_like(search.strip())}%"
        filters.append(ERPPurchaseRecord.reference_number.ilike(pat, escape="\\"))
    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)
    total = int((await session.execute(count_stmt)).scalar_one())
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
        product = (
            await session.execute(
                select(ERPProduct)
                .where(
                    ERPProduct.id == payload.product_id,
                    ERPProduct.organization_id == tenant.organization_id,
                )
                .with_for_update()
            )
        ).scalar_one_or_none()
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

    q_val = qty(payload.quantity)
    unit_cost = money(payload.unit_cost)
    total_amount = money(q_val * unit_cost)

    if payload.status == "received" and product is not None and product.track_inventory:
        product.stock_quantity = qty(product.stock_quantity + q_val)

    purchase = ERPPurchaseRecord(
        organization_id=tenant.organization_id,
        reference_number=ref,
        vendor_id=vendor.id,
        product_id=product.id if product else None,
        department_id=payload.department_id,
        quantity=q_val,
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
                quantity_delta=q_val,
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


_VALID_PURCHASE_TRANSITIONS: dict[str, set[str]] = {
    "draft": {"received", "cancelled"},
    "received": {"cancelled"},
    "cancelled": set(),
}


async def update_purchase(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    purchase_id: uuid.UUID,
    payload: ERPPurchaseUpdate,
    ip_address: str,
) -> ERPPurchaseRead:
    purchase = (
        await session.execute(
            select(ERPPurchaseRecord)
            .where(
                ERPPurchaseRecord.id == purchase_id,
                ERPPurchaseRecord.organization_id == tenant.organization_id,
            )
            .options(
                selectinload(ERPPurchaseRecord.vendor),
                selectinload(ERPPurchaseRecord.product),
            )
        )
    ).scalar_one_or_none()
    if purchase is None:
        raise NotFoundError("Purchase record was not found.")

    if payload.notes is not None:
        purchase.notes = payload.notes.strip()

    if payload.status is not None and payload.status != purchase.status:
        allowed = _VALID_PURCHASE_TRANSITIONS.get(purchase.status, set())
        if payload.status not in allowed:
            raise ConflictError(
                f"Invalid purchase transition '{purchase.status}' -> '{payload.status}'."
            )
        if payload.status == "cancelled" and purchase.financial_status == "recorded":
            raise ConflictError(
                "Purchases recorded in finance cannot be cancelled."
            )
        if (
            purchase.status == "draft"
            and payload.status == "received"
            and purchase.product_id is not None
        ):
            locked_prod = (
                await session.execute(
                    select(ERPProduct)
                    .where(
                        ERPProduct.id == purchase.product_id,
                        ERPProduct.organization_id == tenant.organization_id,
                    )
                    .with_for_update()
                )
            ).scalar_one_or_none()
            if locked_prod is not None and locked_prod.track_inventory:
                locked_prod.stock_quantity = qty(
                    locked_prod.stock_quantity + purchase.quantity
                )
                session.add(
                    ERPInventoryMovement(
                        organization_id=tenant.organization_id,
                        product_id=locked_prod.id,
                        movement_type="in",
                        quantity_delta=purchase.quantity,
                        reference_type="erp_purchase",
                        reference_id=str(purchase.id),
                        notes=f"Received purchase {purchase.reference_number}",
                        actor_user_id=tenant.user_id,
                    )
                )
        elif (
            purchase.status == "received"
            and payload.status == "cancelled"
            and purchase.product_id is not None
        ):
            locked_prod = (
                await session.execute(
                    select(ERPProduct)
                    .where(
                        ERPProduct.id == purchase.product_id,
                        ERPProduct.organization_id == tenant.organization_id,
                    )
                    .with_for_update()
                )
            ).scalar_one_or_none()
            if locked_prod is not None and locked_prod.track_inventory:
                if locked_prod.stock_quantity < purchase.quantity:
                    raise ConflictError(
                        "Cannot cancel purchase after received stock has already been consumed."
                    )
                locked_prod.stock_quantity = qty(
                    locked_prod.stock_quantity - purchase.quantity
                )
                session.add(
                    ERPInventoryMovement(
                        organization_id=tenant.organization_id,
                        product_id=locked_prod.id,
                        movement_type="out",
                        quantity_delta=-purchase.quantity,
                        reference_type="erp_purchase_cancel",
                        reference_id=str(purchase.id),
                        notes=f"Reversed cancelled purchase {purchase.reference_number}",
                        actor_user_id=tenant.user_id,
                    )
                )
        purchase.status = payload.status

    await record_audit_event(
        session,
        action="erp.purchase.update",
        entity_type="erp_purchase",
        entity_id=str(purchase.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"status": purchase.status},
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
    prods = (
        await session.execute(
            select(ERPProduct.is_active).where(ERPProduct.organization_id == org_id)
        )
    ).scalars().all()
    custs = (
        await session.execute(
            select(ERPCustomer.status).where(ERPCustomer.organization_id == org_id)
        )
    ).scalars().all()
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
        await session.execute(
            select(
                ERPSaleRecord.total_amount,
                ERPSaleRecord.status,
                ERPSaleRecord.financial_status,
            ).where(*sale_filters)
        )
    ).all()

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
        products_count=len(prods),
        active_products_count=sum(1 for a in prods if a),
        customers_count=len(custs),
        active_customers_count=sum(1 for s in custs if s == "active"),
        vendors_count=vendors_count,
        sales_count=len(sales_rows),
        sales_total=money(sum((r.total_amount for r in sales_rows), Decimal("0.00"))),
        unbilled_sales_count=sum(
            1
            for r in sales_rows
            if r.status in {"confirmed", "fulfilled"} and r.financial_status == "unbilled"
        ),
        draft_sales_count=sum(1 for r in sales_rows if r.status == "draft"),
        purchases_count=len(purchase_rows),
        purchases_total=money(sum(purchase_rows, Decimal("0.00"))),
    )
