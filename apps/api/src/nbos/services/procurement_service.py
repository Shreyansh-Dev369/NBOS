"""Procurement, Supplier Management, and Supply Chain business services."""

from __future__ import annotations

import secrets
import uuid
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.core.config import Settings
from nbos.core.errors import ConflictError, NotFoundError, ValidationError
from nbos.db.models import (
    RFQ,
    ERPDepartment,
    ERPProduct,
    ERPVendor,
    FinanceCategory,
    FinanceTransaction,
    GoodsReceipt,
    GoodsReceiptItem,
    PurchaseOrder,
    PurchaseOrderItem,
    PurchaseRequest,
    PurchaseRequestItem,
    PurchaseReturn,
    PurchaseReturnItem,
    RFQItem,
    SupplierDocument,
    SupplierInvoice,
    SupplierQuotation,
    SupplierQuotationItem,
    SupplyChainException,
    SupplyChainShipment,
    Warehouse,
    WarehouseTransfer,
)
from nbos.db.repository import TenantContext
from nbos.schemas.inventory import InventoryMovementCreate
from nbos.schemas.procurement import (
    ApprovalDecisionRequest,
    GoodsReceiptCreate,
    GoodsReceiptRead,
    POItemRead,
    PRItemRead,
    PurchaseOrderCreate,
    PurchaseOrderRead,
    PurchaseRequestCreate,
    PurchaseRequestRead,
    PurchaseReturnCreate,
    PurchaseReturnRead,
    RFQCreate,
    RFQRead,
    SupplierDocumentRead,
    SupplierInvoiceCreate,
    SupplierInvoiceRead,
    SupplierPerformanceRead,
    SupplierProfileUpdate,
    SupplierQuotationCreate,
    SupplierQuotationRead,
    SupplyChainExceptionCreate,
    SupplyChainExceptionRead,
    SupplyChainExceptionResolve,
    SupplyChainOverviewRead,
    SupplyChainShipmentCreate,
    SupplyChainShipmentRead,
    SupplyChainShipmentUpdate,
)
from nbos.services._helpers import money, org_today, qty
from nbos.services.audit_service import record_audit_event
from nbos.services.file_storage import read_tenant_file, save_tenant_file
from nbos.services.finance_service import ensure_default_categories
from nbos.services.inventory_service import apply_stock_movement, get_inventory_items_health
from nbos.services.notification_service import notify_users_with_permission
from nbos.services.workflow_service import dispatch_workflow_event

ZERO = Decimal("0.00")
ZERO_QTY = Decimal("0.000")
TRACKING_DISCLAIMER = (
    "Delivery and shipment statuses reflect internally recorded updates only. "
    "No external carrier/logistics API is connected."
)


def _gen_ref(prefix: str) -> str:
    return f"{prefix}-{secrets.token_hex(3).upper()}"


# ---- Suppliers ----


async def list_supplier_profiles(
    session: AsyncSession, *, tenant: TenantContext
) -> list[SupplierPerformanceRead]:
    org_id = tenant.organization_id
    today = org_today(tenant.organization_timezone)
    vendors = (
        (
            await session.execute(
                select(ERPVendor)
                .where(ERPVendor.organization_id == org_id)
                .order_by(ERPVendor.name.asc())
            )
        )
        .scalars()
        .all()
    )
    pos = (
        (
            await session.execute(
                select(PurchaseOrder).where(PurchaseOrder.organization_id == org_id)
            )
        )
        .scalars()
        .all()
    )
    returns = (
        await session.execute(
            select(PurchaseReturn.vendor_id, func.count(PurchaseReturn.id))
            .where(PurchaseReturn.organization_id == org_id)
            .group_by(PurchaseReturn.vendor_id)
        )
    ).all()
    ret_map = {vid: int(c) for vid, c in returns}

    out: list[SupplierPerformanceRead] = []
    for v in vendors:
        vpos = [p for p in pos if p.vendor_id == v.id]
        recv_cnt = sum(1 for p in vpos if p.status in {"received", "closed"})
        delayed_cnt = sum(
            1
            for p in vpos
            if p.status in {"approved", "partially_received"}
            and p.expected_delivery_date is not None
            and p.expected_delivery_date < today
        )
        spend = money(sum((p.total_amount for p in vpos if p.status != "cancelled"), ZERO))
        out.append(
            SupplierPerformanceRead(
                vendor_id=v.id,
                vendor_code=v.vendor_code,
                vendor_name=v.name,
                category=v.category,
                status=v.status,
                supplier_tier=v.supplier_tier,
                lead_time_days=v.lead_time_days,
                contact_name=v.contact_name,
                email=v.email,
                phone=v.phone,
                rating=v.rating,
                total_purchase_orders=len(vpos),
                received_purchase_orders=recv_cnt,
                delayed_purchase_orders=delayed_cnt,
                total_spend=spend,
                return_count=ret_map.get(v.id, 0),
            )
        )
    return out


async def update_supplier_profile(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    vendor_id: uuid.UUID,
    payload: SupplierProfileUpdate,
    ip_address: str,
) -> ERPVendor:
    v = (
        await session.execute(
            select(ERPVendor).where(
                ERPVendor.id == vendor_id, ERPVendor.organization_id == tenant.organization_id
            )
        )
    ).scalar_one_or_none()
    if v is None:
        raise NotFoundError("Supplier was not found.")
    for attr in ("contact_name", "website", "tax_id", "address", "supplier_tier"):
        val = getattr(payload, attr)
        if val is not None:
            setattr(v, attr, str(val).strip())
    if payload.lead_time_days is not None:
        v.lead_time_days = payload.lead_time_days
    if payload.rating is not None:
        v.rating = money(payload.rating)
    await record_audit_event(
        session,
        action="procurement.supplier.update",
        entity_type="erp_vendor",
        entity_id=str(v.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"vendor_code": v.vendor_code, "tier": v.supplier_tier},
    )
    await session.commit()
    await session.refresh(v)
    return v


async def upload_supplier_document(
    session: AsyncSession,
    *,
    settings: Settings,
    tenant: TenantContext,
    vendor_id: uuid.UUID,
    title: str,
    category: str,
    filename: str,
    content_type: str | None,
    payload: bytes,
    ip_address: str,
) -> SupplierDocumentRead:
    v = (
        await session.execute(
            select(ERPVendor.id).where(
                ERPVendor.id == vendor_id, ERPVendor.organization_id == tenant.organization_id
            )
        )
    ).scalar_one_or_none()
    if v is None:
        raise NotFoundError("Supplier was not found.")
    stored = save_tenant_file(
        settings=settings,
        organization_id=tenant.organization_id,
        namespace="supplier_docs",
        original_filename=filename,
        content_type=content_type,
        payload=payload,
    )
    doc = SupplierDocument(
        organization_id=tenant.organization_id,
        vendor_id=vendor_id,
        title=title.strip() or stored.safe_filename,
        category=category.strip() or "contract",
        filename=stored.safe_filename,
        mime_type=stored.mime_type,
        file_size_bytes=stored.size_bytes,
        sha256_hex=stored.sha256_hex,
        storage_key=stored.storage_key,
        uploaded_by_user_id=tenant.user_id,
    )
    session.add(doc)
    await session.flush()
    await record_audit_event(
        session,
        action="procurement.supplier_doc.upload",
        entity_type="supplier_document",
        entity_id=str(doc.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"vendor_id": str(vendor_id)},
    )
    await session.commit()
    return SupplierDocumentRead.model_validate(doc, from_attributes=True)


async def list_supplier_documents(
    session: AsyncSession, *, tenant: TenantContext, vendor_id: uuid.UUID
) -> list[SupplierDocumentRead]:
    rows = (
        (
            await session.execute(
                select(SupplierDocument)
                .where(
                    SupplierDocument.organization_id == tenant.organization_id,
                    SupplierDocument.vendor_id == vendor_id,
                )
                .order_by(SupplierDocument.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return [SupplierDocumentRead.model_validate(r, from_attributes=True) for r in rows]


async def download_supplier_document(
    session: AsyncSession,
    *,
    settings: Settings,
    tenant: TenantContext,
    document_id: uuid.UUID,
) -> tuple[SupplierDocument, bytes]:
    doc = (
        await session.execute(
            select(SupplierDocument).where(
                SupplierDocument.id == document_id,
                SupplierDocument.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if doc is None:
        raise NotFoundError("Supplier document was not found.")
    return doc, read_tenant_file(
        settings=settings, organization_id=tenant.organization_id, storage_key=doc.storage_key
    )


# ---- Purchase Requests ----


def _pr_to_read(pr: PurchaseRequest) -> PurchaseRequestRead:
    return PurchaseRequestRead(
        id=pr.id,
        pr_number=pr.pr_number,
        title=pr.title,
        department_id=pr.department_id,
        department_name=pr.department.name if pr.department else None,
        needed_by_date=pr.needed_by_date,
        estimated_total=pr.estimated_total,
        currency=pr.currency,
        status=pr.status,
        rejection_reason=pr.rejection_reason,
        notes=pr.notes,
        created_at=pr.created_at,
        items=[
            PRItemRead(
                id=i.id,
                product_id=i.product_id,
                description=i.description,
                quantity=i.quantity,
                estimated_unit_cost=i.estimated_unit_cost,
                line_total=i.line_total,
            )
            for i in pr.items
        ],
    )


async def list_purchase_requests(
    session: AsyncSession, *, tenant: TenantContext
) -> list[PurchaseRequestRead]:
    rows = (
        (
            await session.execute(
                select(PurchaseRequest)
                .where(PurchaseRequest.organization_id == tenant.organization_id)
                .options(
                    selectinload(PurchaseRequest.items), selectinload(PurchaseRequest.department)
                )
                .order_by(PurchaseRequest.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return [_pr_to_read(p) for p in rows]


async def create_purchase_request(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: PurchaseRequestCreate,
    ip_address: str,
) -> PurchaseRequestRead:
    org_id = tenant.organization_id
    if payload.department_id is not None:
        dept = (
            await session.execute(
                select(ERPDepartment.id).where(
                    ERPDepartment.id == payload.department_id,
                    ERPDepartment.organization_id == org_id,
                )
            )
        ).scalar_one_or_none()
        if dept is None:
            raise ValidationError("Department does not belong to this organization.")
    pr = PurchaseRequest(
        organization_id=org_id,
        pr_number=_gen_ref("PR"),
        title=payload.title.strip(),
        department_id=payload.department_id,
        requested_by_user_id=tenant.user_id,
        needed_by_date=payload.needed_by_date,
        currency=payload.currency.upper(),
        status="draft",
        notes=payload.notes.strip(),
    )
    session.add(pr)
    await session.flush()
    est_total = ZERO
    for it in payload.items:
        if it.product_id is not None:
            ok = (
                await session.execute(
                    select(ERPProduct.id).where(
                        ERPProduct.id == it.product_id, ERPProduct.organization_id == org_id
                    )
                )
            ).scalar_one_or_none()
            if ok is None:
                raise ValidationError("Product does not belong to this organization.")
        q = qty(it.quantity)
        cost = money(it.estimated_unit_cost)
        line_tot = money(q * cost)
        est_total = money(est_total + line_tot)
        session.add(
            PurchaseRequestItem(
                organization_id=org_id,
                purchase_request_id=pr.id,
                product_id=it.product_id,
                description=it.description.strip(),
                quantity=q,
                estimated_unit_cost=cost,
                line_total=line_tot,
            )
        )
    pr.estimated_total = est_total
    await record_audit_event(
        session,
        action="procurement.pr.create",
        entity_type="purchase_request",
        entity_id=str(pr.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"pr_number": pr.pr_number, "estimated_total": str(est_total)},
    )
    await session.commit()
    loaded = (
        await session.execute(
            select(PurchaseRequest)
            .where(PurchaseRequest.id == pr.id)
            .options(selectinload(PurchaseRequest.items), selectinload(PurchaseRequest.department))
        )
    ).scalar_one()
    return _pr_to_read(loaded)


async def submit_purchase_request(
    session: AsyncSession, *, tenant: TenantContext, pr_id: uuid.UUID, ip_address: str
) -> PurchaseRequestRead:
    pr = (
        await session.execute(
            select(PurchaseRequest)
            .where(
                PurchaseRequest.id == pr_id,
                PurchaseRequest.organization_id == tenant.organization_id,
            )
            .options(selectinload(PurchaseRequest.items), selectinload(PurchaseRequest.department))
            .with_for_update()
        )
    ).scalar_one_or_none()
    if pr is None:
        raise NotFoundError("Purchase request was not found.")
    if pr.status != "draft":
        raise ConflictError(
            f"Only draft purchase requests can be submitted (current: {pr.status})."
        )
    pr.status = "pending_approval"
    await notify_users_with_permission(
        session,
        organization_id=tenant.organization_id,
        permission_code="procurement.approve",
        exclude_user_id=tenant.user_id,
        category="procurement",
        title=f"PR awaiting approval: {pr.pr_number}",
        body=pr.title,
        action_url="/app/procurement",
    )
    await record_audit_event(
        session,
        action="procurement.pr.submit",
        entity_type="purchase_request",
        entity_id=str(pr.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"pr_number": pr.pr_number},
    )
    await session.commit()
    return _pr_to_read(pr)


async def decide_purchase_request(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    pr_id: uuid.UUID,
    payload: ApprovalDecisionRequest,
    ip_address: str,
) -> PurchaseRequestRead:
    pr = (
        await session.execute(
            select(PurchaseRequest)
            .where(
                PurchaseRequest.id == pr_id,
                PurchaseRequest.organization_id == tenant.organization_id,
            )
            .options(selectinload(PurchaseRequest.items), selectinload(PurchaseRequest.department))
            .with_for_update()
        )
    ).scalar_one_or_none()
    if pr is None:
        raise NotFoundError("Purchase request was not found.")
    if pr.status != "pending_approval":
        raise ConflictError(f"PR is not awaiting approval (current: {pr.status}).")
    if payload.decision == "reject":
        if not payload.rejection_reason.strip():
            raise ValidationError("Provide a rejection reason.")
        pr.status = "rejected"
        pr.rejection_reason = payload.rejection_reason.strip()
    else:
        pr.status = "approved"
        pr.approved_by_user_id = tenant.user_id
    await record_audit_event(
        session,
        action=f"procurement.pr.{pr.status}",
        entity_type="purchase_request",
        entity_id=str(pr.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"pr_number": pr.pr_number, "status": pr.status},
    )
    await session.commit()
    return _pr_to_read(pr)


# ---- RFQs & Quotations ----


async def create_rfq(
    session: AsyncSession, *, tenant: TenantContext, payload: RFQCreate, ip_address: str
) -> RFQRead:
    org_id = tenant.organization_id
    if payload.purchase_request_id is not None:
        pr = (
            await session.execute(
                select(PurchaseRequest.id).where(
                    PurchaseRequest.id == payload.purchase_request_id,
                    PurchaseRequest.organization_id == org_id,
                )
            )
        ).scalar_one_or_none()
        if pr is None:
            raise ValidationError("Purchase request does not belong to this organization.")
    rfq = RFQ(
        organization_id=org_id,
        rfq_number=_gen_ref("RFQ"),
        title=payload.title.strip(),
        purchase_request_id=payload.purchase_request_id,
        due_date=payload.due_date,
        status="open",
        notes=payload.notes.strip(),
    )
    session.add(rfq)
    await session.flush()
    for it in payload.items:
        if it.product_id is not None:
            ok = (
                await session.execute(
                    select(ERPProduct.id).where(
                        ERPProduct.id == it.product_id, ERPProduct.organization_id == org_id
                    )
                )
            ).scalar_one_or_none()
            if ok is None:
                raise ValidationError("Product does not belong to this organization.")
        session.add(
            RFQItem(
                organization_id=org_id,
                rfq_id=rfq.id,
                product_id=it.product_id,
                description=it.description.strip(),
                quantity=qty(it.quantity),
            )
        )
    await record_audit_event(
        session,
        action="procurement.rfq.create",
        entity_type="rfq",
        entity_id=str(rfq.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"rfq_number": rfq.rfq_number},
    )
    await session.commit()
    return RFQRead(
        id=rfq.id,
        rfq_number=rfq.rfq_number,
        title=rfq.title,
        purchase_request_id=rfq.purchase_request_id,
        due_date=rfq.due_date,
        status=rfq.status,
        notes=rfq.notes,
        created_at=rfq.created_at,
        quotation_count=0,
    )


async def list_rfqs(session: AsyncSession, *, tenant: TenantContext) -> list[RFQRead]:
    rows = (
        (
            await session.execute(
                select(RFQ)
                .where(RFQ.organization_id == tenant.organization_id)
                .order_by(RFQ.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    q_counts = (
        await session.execute(
            select(SupplierQuotation.rfq_id, func.count(SupplierQuotation.id))
            .where(SupplierQuotation.organization_id == tenant.organization_id)
            .group_by(SupplierQuotation.rfq_id)
        )
    ).all()
    cmap = {rid: int(c) for rid, c in q_counts}
    return [
        RFQRead(
            id=r.id,
            rfq_number=r.rfq_number,
            title=r.title,
            purchase_request_id=r.purchase_request_id,
            due_date=r.due_date,
            status=r.status,
            notes=r.notes,
            created_at=r.created_at,
            quotation_count=cmap.get(r.id, 0),
        )
        for r in rows
    ]


async def create_quotation(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: SupplierQuotationCreate,
    ip_address: str,
) -> SupplierQuotationRead:
    org_id = tenant.organization_id
    rfq = (
        await session.execute(
            select(RFQ).where(RFQ.id == payload.rfq_id, RFQ.organization_id == org_id)
        )
    ).scalar_one_or_none()
    vendor = (
        await session.execute(
            select(ERPVendor).where(
                ERPVendor.id == payload.vendor_id, ERPVendor.organization_id == org_id
            )
        )
    ).scalar_one_or_none()
    if rfq is None or vendor is None:
        raise ValidationError("RFQ and supplier must belong to this organization.")
    if rfq.status != "open":
        raise ConflictError(f"Cannot submit quotations for RFQ in status '{rfq.status}'.")
    qrec = SupplierQuotation(
        organization_id=org_id,
        rfq_id=rfq.id,
        vendor_id=vendor.id,
        quote_reference=payload.quote_reference.strip(),
        currency=payload.currency.upper(),
        valid_until=payload.valid_until,
        lead_time_days=payload.lead_time_days,
        status="submitted",
        notes=payload.notes.strip(),
    )
    session.add(qrec)
    await session.flush()
    total = ZERO
    for it in payload.items:
        if it.product_id is not None:
            ok = (
                await session.execute(
                    select(ERPProduct.id).where(
                        ERPProduct.id == it.product_id, ERPProduct.organization_id == org_id
                    )
                )
            ).scalar_one_or_none()
            if ok is None:
                raise ValidationError("Product does not belong to this organization.")
        q = qty(it.quantity)
        cost = money(it.unit_cost)
        lt = money(q * cost)
        total = money(total + lt)
        session.add(
            SupplierQuotationItem(
                organization_id=org_id,
                quotation_id=qrec.id,
                product_id=it.product_id,
                description=it.description.strip(),
                quantity=q,
                unit_cost=cost,
                line_total=lt,
            )
        )
    qrec.total_amount = total
    await record_audit_event(
        session,
        action="procurement.quotation.create",
        entity_type="supplier_quotation",
        entity_id=str(qrec.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"rfq_id": str(rfq.id), "vendor_code": vendor.vendor_code},
    )
    await session.commit()
    return SupplierQuotationRead(
        id=qrec.id,
        rfq_id=qrec.rfq_id,
        vendor_id=vendor.id,
        vendor_name=vendor.name,
        quote_reference=qrec.quote_reference,
        currency=qrec.currency,
        total_amount=qrec.total_amount,
        valid_until=qrec.valid_until,
        lead_time_days=qrec.lead_time_days,
        status=qrec.status,
        notes=qrec.notes,
        created_at=qrec.created_at,
    )


async def list_quotations(
    session: AsyncSession, *, tenant: TenantContext
) -> list[SupplierQuotationRead]:
    rows = (
        (
            await session.execute(
                select(SupplierQuotation)
                .where(SupplierQuotation.organization_id == tenant.organization_id)
                .options(selectinload(SupplierQuotation.vendor))
                .order_by(SupplierQuotation.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return [
        SupplierQuotationRead(
            id=q.id,
            rfq_id=q.rfq_id,
            vendor_id=q.vendor_id,
            vendor_name=q.vendor.name,
            quote_reference=q.quote_reference,
            currency=q.currency,
            total_amount=q.total_amount,
            valid_until=q.valid_until,
            lead_time_days=q.lead_time_days,
            status=q.status,
            notes=q.notes,
            created_at=q.created_at,
        )
        for q in rows
    ]


async def select_quotation(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    quotation_id: uuid.UUID,
    ip_address: str,
) -> SupplierQuotationRead:
    org_id = tenant.organization_id
    target = (
        await session.execute(
            select(SupplierQuotation)
            .where(
                SupplierQuotation.id == quotation_id,
                SupplierQuotation.organization_id == org_id,
            )
            .options(selectinload(SupplierQuotation.vendor))
            .with_for_update()
        )
    ).scalar_one_or_none()
    if target is None:
        raise NotFoundError("Supplier quotation was not found.")
    rfq = (
        await session.execute(
            select(RFQ)
            .where(RFQ.id == target.rfq_id, RFQ.organization_id == org_id)
            .with_for_update()
        )
    ).scalar_one()
    if rfq.status in {"closed", "cancelled"}:
        raise ConflictError(f"Cannot select a quotation on a {rfq.status} RFQ.")
    if rfq.status == "awarded" and target.status != "selected":
        raise ConflictError("RFQ has already been awarded to another supplier.")
    siblings = (
        (
            await session.execute(
                select(SupplierQuotation).where(
                    SupplierQuotation.organization_id == org_id,
                    SupplierQuotation.rfq_id == rfq.id,
                )
            )
        )
        .scalars()
        .all()
    )
    for sib in siblings:
        sib.status = "selected" if sib.id == target.id else "rejected"
    rfq.status = "awarded"
    await record_audit_event(
        session,
        action="procurement.quotation.select",
        entity_type="supplier_quotation",
        entity_id=str(target.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={
            "rfq_number": rfq.rfq_number,
            "vendor_code": target.vendor.vendor_code,
            "total_amount": str(target.total_amount),
        },
    )
    await session.commit()
    return SupplierQuotationRead(
        id=target.id,
        rfq_id=target.rfq_id,
        vendor_id=target.vendor_id,
        vendor_name=target.vendor.name,
        quote_reference=target.quote_reference,
        currency=target.currency,
        total_amount=target.total_amount,
        valid_until=target.valid_until,
        lead_time_days=target.lead_time_days,
        status=target.status,
        notes=target.notes,
        created_at=target.created_at,
    )


# ---- Purchase Orders, GRNs, Supplier Invoices & Returns ----


def _po_to_read(po: PurchaseOrder) -> PurchaseOrderRead:
    return PurchaseOrderRead(
        id=po.id,
        po_number=po.po_number,
        vendor_id=po.vendor_id,
        vendor_name=po.vendor.name,
        purchase_request_id=po.purchase_request_id,
        warehouse_id=po.warehouse_id,
        warehouse_name=po.warehouse.name if po.warehouse else None,
        order_date=po.order_date,
        expected_delivery_date=po.expected_delivery_date,
        currency=po.currency,
        subtotal_amount=po.subtotal_amount,
        tax_amount=po.tax_amount,
        total_amount=po.total_amount,
        status=po.status,
        notes=po.notes,
        approved_at=po.approved_at,
        created_at=po.created_at,
        items=[
            POItemRead(
                id=i.id,
                product_id=i.product_id,
                product_sku=i.product.sku if i.product else None,
                description=i.description,
                quantity=i.quantity,
                received_qty=i.received_qty,
                unit_cost=i.unit_cost,
                tax_rate_percent=i.tax_rate_percent,
                line_total=i.line_total,
            )
            for i in po.items
        ],
    )


async def _load_po(
    session: AsyncSession, org_id: uuid.UUID, po_id: uuid.UUID, *, for_update: bool = False
) -> PurchaseOrder:
    stmt = (
        select(PurchaseOrder)
        .where(PurchaseOrder.id == po_id, PurchaseOrder.organization_id == org_id)
        .options(
            selectinload(PurchaseOrder.vendor),
            selectinload(PurchaseOrder.warehouse),
            selectinload(PurchaseOrder.items).selectinload(PurchaseOrderItem.product),
        )
    )
    if for_update:
        stmt = stmt.with_for_update()
    po = (await session.execute(stmt)).scalar_one_or_none()
    if po is None:
        raise NotFoundError("Purchase order was not found.")
    return po


async def list_purchase_orders(
    session: AsyncSession, *, tenant: TenantContext
) -> list[PurchaseOrderRead]:
    rows = (
        (
            await session.execute(
                select(PurchaseOrder)
                .where(PurchaseOrder.organization_id == tenant.organization_id)
                .options(
                    selectinload(PurchaseOrder.vendor),
                    selectinload(PurchaseOrder.warehouse),
                    selectinload(PurchaseOrder.items).selectinload(PurchaseOrderItem.product),
                )
                .order_by(PurchaseOrder.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return [_po_to_read(p) for p in rows]


async def create_purchase_order(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: PurchaseOrderCreate,
    ip_address: str,
) -> PurchaseOrderRead:
    org_id = tenant.organization_id
    vendor = (
        await session.execute(
            select(ERPVendor).where(
                ERPVendor.id == payload.vendor_id, ERPVendor.organization_id == org_id
            )
        )
    ).scalar_one_or_none()
    if vendor is None:
        raise ValidationError("Supplier does not belong to this organization.")
    if payload.warehouse_id is not None:
        wh = (
            await session.execute(
                select(Warehouse.id).where(
                    Warehouse.id == payload.warehouse_id, Warehouse.organization_id == org_id
                )
            )
        ).scalar_one_or_none()
        if wh is None:
            raise ValidationError("Warehouse does not belong to this organization.")
    if payload.purchase_request_id is not None:
        pr = (
            await session.execute(
                select(PurchaseRequest).where(
                    PurchaseRequest.id == payload.purchase_request_id,
                    PurchaseRequest.organization_id == org_id,
                )
            )
        ).scalar_one_or_none()
        if pr is None:
            raise ValidationError("Purchase request does not belong to this organization.")
        if pr.status == "approved":
            pr.status = "converted"

    po = PurchaseOrder(
        organization_id=org_id,
        po_number=_gen_ref("PO"),
        vendor_id=vendor.id,
        purchase_request_id=payload.purchase_request_id,
        warehouse_id=payload.warehouse_id,
        order_date=payload.order_date or org_today(tenant.organization_timezone),
        expected_delivery_date=payload.expected_delivery_date,
        currency=payload.currency.upper(),
        status="draft",
        notes=payload.notes.strip(),
    )
    session.add(po)
    await session.flush()

    subtotal = ZERO
    tax_total = ZERO
    for it in payload.items:
        if it.product_id is not None:
            ok = (
                await session.execute(
                    select(ERPProduct.id).where(
                        ERPProduct.id == it.product_id, ERPProduct.organization_id == org_id
                    )
                )
            ).scalar_one_or_none()
            if ok is None:
                raise ValidationError("Product does not belong to this organization.")
        q = qty(it.quantity)
        unit = money(it.unit_cost)
        line_sub = money(q * unit)
        line_tax = money((line_sub * money(it.tax_rate_percent)) / Decimal("100"))
        line_tot = money(line_sub + line_tax)
        subtotal = money(subtotal + line_sub)
        tax_total = money(tax_total + line_tax)
        session.add(
            PurchaseOrderItem(
                organization_id=org_id,
                purchase_order_id=po.id,
                product_id=it.product_id,
                description=it.description.strip(),
                quantity=q,
                unit_cost=unit,
                tax_rate_percent=money(it.tax_rate_percent),
                line_total=line_tot,
            )
        )
    po.subtotal_amount = subtotal
    po.tax_amount = tax_total
    po.total_amount = money(subtotal + tax_total)

    await record_audit_event(
        session,
        action="procurement.po.create",
        entity_type="purchase_order",
        entity_id=str(po.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={
            "po_number": po.po_number,
            "vendor": vendor.vendor_code,
            "total": str(po.total_amount),
        },
    )
    await session.commit()
    return _po_to_read(await _load_po(session, org_id, po.id))


async def approve_purchase_order(
    session: AsyncSession, *, tenant: TenantContext, po_id: uuid.UUID, ip_address: str
) -> PurchaseOrderRead:
    po = await _load_po(session, tenant.organization_id, po_id, for_update=True)
    if po.status not in {"draft", "pending_approval"}:
        raise ConflictError(f"Purchase order cannot be approved from status '{po.status}'.")
    po.status = "approved"
    po.approved_by_user_id = tenant.user_id
    po.approved_at = datetime.now(UTC)
    await record_audit_event(
        session,
        action="procurement.po.approve",
        entity_type="purchase_order",
        entity_id=str(po.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"po_number": po.po_number},
    )
    await dispatch_workflow_event(
        session,
        organization_id=tenant.organization_id,
        event_type="procurement.po.approved",
        event_id=str(po.id),
        payload={"po_id": str(po.id), "po_number": po.po_number, "total": str(po.total_amount)},
        tenant=tenant,
    )
    await session.commit()
    return _po_to_read(await _load_po(session, tenant.organization_id, po.id))


async def record_goods_receipt(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: GoodsReceiptCreate,
    ip_address: str,
) -> GoodsReceiptRead:
    """Record GRN against an approved PO and atomically increment inventory."""
    org_id = tenant.organization_id
    po = await _load_po(session, org_id, payload.purchase_order_id, for_update=True)
    if po.status not in {"approved", "partially_received"}:
        raise ConflictError(
            "Goods can only be received for approved/partially_received POs "
            f"(current: {po.status})."
        )
    wh_id = payload.warehouse_id or po.warehouse_id
    grn = GoodsReceipt(
        organization_id=org_id,
        grn_number=_gen_ref("GRN"),
        purchase_order_id=po.id,
        warehouse_id=wh_id,
        received_date=payload.received_date or org_today(tenant.organization_timezone),
        received_by_user_id=tenant.user_id,
        notes=payload.notes.strip(),
    )
    session.add(grn)
    await session.flush()

    items_by_id = {i.id: i for i in po.items}
    for r_it in payload.items:
        poi = items_by_id.get(r_it.po_item_id)
        if poi is None:
            raise ValidationError("PO item does not belong to this purchase order.")
        rcv = qty(r_it.received_qty)
        dmg = qty(r_it.damaged_qty)
        if rcv + dmg <= ZERO_QTY:
            continue
        remaining = qty(poi.quantity - poi.received_qty)
        if rcv + dmg > remaining:
            raise ConflictError(
                f"Receipt quantity ({rcv + dmg}) exceeds remaining PO quantity ({remaining})."
            )
        poi.received_qty = qty(poi.received_qty + rcv + dmg)
        session.add(
            GoodsReceiptItem(
                organization_id=org_id,
                goods_receipt_id=grn.id,
                po_item_id=poi.id,
                product_id=poi.product_id,
                received_qty=rcv,
                damaged_qty=dmg,
            )
        )
        if poi.product_id is not None and (rcv + dmg) > ZERO_QTY:
            await apply_stock_movement(
                session,
                tenant=tenant,
                payload=InventoryMovementCreate(
                    product_id=poi.product_id,
                    warehouse_id=wh_id,
                    movement_type="purchase_receipt",
                    quantity_delta=qty(rcv + dmg),
                    unit_cost=poi.unit_cost,
                    reference_type="goods_receipt",
                    reference_id=grn.grn_number,
                    idempotency_key=f"grn:{grn.id.hex}:{poi.id.hex}",
                    notes=f"GRN {grn.grn_number} against {po.po_number}",
                ),
                ip_address=ip_address,
                source_module="procurement",
                commit=False,
            )
            if dmg > ZERO_QTY:
                await apply_stock_movement(
                    session,
                    tenant=tenant,
                    payload=InventoryMovementCreate(
                        product_id=poi.product_id,
                        warehouse_id=wh_id,
                        movement_type="damaged",
                        quantity_delta=dmg,
                        reference_type="goods_receipt_damaged",
                        reference_id=grn.grn_number,
                        idempotency_key=f"grn-dmg:{grn.id.hex}:{poi.id.hex}",
                        notes=f"Damaged on receipt {grn.grn_number}",
                    ),
                    ip_address=ip_address,
                    source_module="procurement",
                    commit=False,
                )

    all_received = all(i.received_qty >= i.quantity for i in po.items)
    po.status = "received" if all_received else "partially_received"
    await record_audit_event(
        session,
        action="procurement.grn.create",
        entity_type="goods_receipt",
        entity_id=str(grn.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"grn_number": grn.grn_number, "po_number": po.po_number, "po_status": po.status},
    )
    await dispatch_workflow_event(
        session,
        organization_id=org_id,
        event_type="procurement.goods.received",
        event_id=str(grn.id),
        payload={"grn_id": str(grn.id), "po_number": po.po_number, "po_status": po.status},
        tenant=tenant,
    )
    await session.commit()
    return GoodsReceiptRead(
        id=grn.id,
        grn_number=grn.grn_number,
        purchase_order_id=po.id,
        po_number=po.po_number,
        warehouse_id=grn.warehouse_id,
        received_date=grn.received_date,
        notes=grn.notes,
        created_at=grn.created_at,
    )


async def list_goods_receipts(
    session: AsyncSession, *, tenant: TenantContext
) -> list[GoodsReceiptRead]:
    rows = (
        (
            await session.execute(
                select(GoodsReceipt)
                .where(GoodsReceipt.organization_id == tenant.organization_id)
                .options(selectinload(GoodsReceipt.purchase_order))
                .order_by(GoodsReceipt.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return [
        GoodsReceiptRead(
            id=g.id,
            grn_number=g.grn_number,
            purchase_order_id=g.purchase_order_id,
            po_number=g.purchase_order.po_number,
            warehouse_id=g.warehouse_id,
            received_date=g.received_date,
            notes=g.notes,
            created_at=g.created_at,
        )
        for g in rows
    ]


async def create_supplier_invoice(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: SupplierInvoiceCreate,
    ip_address: str,
) -> SupplierInvoiceRead:
    org_id = tenant.organization_id
    vendor = (
        await session.execute(
            select(ERPVendor).where(
                ERPVendor.id == payload.vendor_id, ERPVendor.organization_id == org_id
            )
        )
    ).scalar_one_or_none()
    if vendor is None:
        raise ValidationError("Supplier does not belong to this organization.")
    po_num: str | None = None
    if payload.purchase_order_id is not None:
        po = (
            await session.execute(
                select(PurchaseOrder).where(
                    PurchaseOrder.id == payload.purchase_order_id,
                    PurchaseOrder.organization_id == org_id,
                )
            )
        ).scalar_one_or_none()
        if po is None:
            raise ValidationError("Purchase order does not belong to this organization.")
        po_num = po.po_number
    dup = (
        await session.execute(
            select(SupplierInvoice.id).where(
                SupplierInvoice.organization_id == org_id,
                SupplierInvoice.invoice_number == payload.invoice_number.strip(),
            )
        )
    ).scalar_one_or_none()
    if dup is not None:
        raise ConflictError(f"Supplier invoice '{payload.invoice_number}' already exists.")
    inv = SupplierInvoice(
        organization_id=org_id,
        invoice_number=payload.invoice_number.strip(),
        vendor_id=vendor.id,
        purchase_order_id=payload.purchase_order_id,
        invoice_date=payload.invoice_date,
        due_date=payload.due_date,
        currency=payload.currency.upper(),
        amount=money(payload.amount),
        status="recorded",
        notes=payload.notes.strip(),
    )
    session.add(inv)
    await session.flush()
    await record_audit_event(
        session,
        action="procurement.supplier_invoice.create",
        entity_type="supplier_invoice",
        entity_id=str(inv.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"invoice_number": inv.invoice_number, "amount": str(inv.amount)},
    )
    await session.commit()
    return SupplierInvoiceRead(
        id=inv.id,
        invoice_number=inv.invoice_number,
        vendor_id=vendor.id,
        vendor_name=vendor.name,
        purchase_order_id=inv.purchase_order_id,
        po_number=po_num,
        invoice_date=inv.invoice_date,
        due_date=inv.due_date,
        currency=inv.currency,
        amount=inv.amount,
        status=inv.status,
        finance_transaction_id=inv.finance_transaction_id,
        notes=inv.notes,
        created_at=inv.created_at,
    )


async def list_supplier_invoices(
    session: AsyncSession, *, tenant: TenantContext
) -> list[SupplierInvoiceRead]:
    rows = (
        (
            await session.execute(
                select(SupplierInvoice)
                .where(SupplierInvoice.organization_id == tenant.organization_id)
                .options(
                    selectinload(SupplierInvoice.vendor),
                    selectinload(SupplierInvoice.purchase_order),
                )
                .order_by(SupplierInvoice.invoice_date.desc())
            )
        )
        .scalars()
        .all()
    )
    return [
        SupplierInvoiceRead(
            id=i.id,
            invoice_number=i.invoice_number,
            vendor_id=i.vendor_id,
            vendor_name=i.vendor.name,
            purchase_order_id=i.purchase_order_id,
            po_number=i.purchase_order.po_number if i.purchase_order else None,
            invoice_date=i.invoice_date,
            due_date=i.due_date,
            currency=i.currency,
            amount=i.amount,
            status=i.status,
            finance_transaction_id=i.finance_transaction_id,
            notes=i.notes,
            created_at=i.created_at,
        )
        for i in rows
    ]


async def reconcile_supplier_invoice(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    invoice_id: uuid.UUID,
    ip_address: str,
) -> SupplierInvoiceRead:
    org_id = tenant.organization_id
    inv = (
        await session.execute(
            select(SupplierInvoice)
            .where(
                SupplierInvoice.id == invoice_id,
                SupplierInvoice.organization_id == org_id,
            )
            .options(
                selectinload(SupplierInvoice.vendor),
                selectinload(SupplierInvoice.purchase_order),
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if inv is None:
        raise NotFoundError("Supplier invoice was not found.")
    if inv.status == "reconciled":
        raise ConflictError("Supplier invoice is already reconciled to Finance.")
    cats = await ensure_default_categories(session, organization_id=org_id)
    vendor_cat = next(
        (c for c in cats if c.kind == "expense" and "vendor" in c.name.lower()),
        None,
    )
    if vendor_cat is None:
        vendor_cat = FinanceCategory(
            organization_id=org_id,
            name="Vendor Purchases",
            kind="expense",
            is_system=True,
        )
        session.add(vendor_cat)
        await session.flush()
    tx = FinanceTransaction(
        organization_id=org_id,
        kind="expense",
        category_id=vendor_cat.id,
        amount=inv.amount,
        currency=inv.currency,
        transaction_date=inv.invoice_date,
        description=f"Supplier invoice {inv.invoice_number} — {inv.vendor.name}",
        vendor_id=inv.vendor_id,
        created_by_user_id=tenant.user_id,
    )
    session.add(tx)
    await session.flush()
    inv.finance_transaction_id = tx.id
    inv.status = "reconciled"
    if inv.purchase_order is not None and inv.purchase_order.status == "received":
        inv.purchase_order.status = "closed"
    await record_audit_event(
        session,
        action="procurement.supplier_invoice.reconcile",
        entity_type="supplier_invoice",
        entity_id=str(inv.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"invoice_number": inv.invoice_number, "finance_tx": str(tx.id)},
    )
    await session.commit()
    return SupplierInvoiceRead(
        id=inv.id,
        invoice_number=inv.invoice_number,
        vendor_id=inv.vendor_id,
        vendor_name=inv.vendor.name,
        purchase_order_id=inv.purchase_order_id,
        po_number=inv.purchase_order.po_number if inv.purchase_order else None,
        invoice_date=inv.invoice_date,
        due_date=inv.due_date,
        currency=inv.currency,
        amount=inv.amount,
        status=inv.status,
        finance_transaction_id=inv.finance_transaction_id,
        notes=inv.notes,
        created_at=inv.created_at,
    )


async def create_purchase_return(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: PurchaseReturnCreate,
    ip_address: str,
) -> PurchaseReturnRead:
    org_id = tenant.organization_id
    po = await _load_po(session, org_id, payload.purchase_order_id, for_update=True)
    if po.status not in {"partially_received", "received", "closed"}:
        raise ConflictError(
            "Purchase returns require received goods on the purchase order "
            f"(current: {po.status})."
        )
    wh_id = payload.warehouse_id or po.warehouse_id
    if wh_id is not None:
        wh_ok = (
            await session.execute(
                select(Warehouse.id).where(
                    Warehouse.id == wh_id, Warehouse.organization_id == org_id
                )
            )
        ).scalar_one_or_none()
        if wh_ok is None:
            raise ValidationError("Warehouse does not belong to this organization.")
    received_by_prod: dict[uuid.UUID, Decimal] = {}
    for poi in po.items:
        if poi.product_id is not None and poi.received_qty > ZERO_QTY:
            received_by_prod[poi.product_id] = qty(
                received_by_prod.get(poi.product_id, ZERO_QTY) + poi.received_qty
            )
    prior_rows = (
        await session.execute(
            select(
                PurchaseReturnItem.product_id,
                func.coalesce(func.sum(PurchaseReturnItem.quantity), 0),
            )
            .join(PurchaseReturn, PurchaseReturn.id == PurchaseReturnItem.purchase_return_id)
            .where(
                PurchaseReturn.organization_id == org_id,
                PurchaseReturn.purchase_order_id == po.id,
            )
            .group_by(PurchaseReturnItem.product_id)
        )
    ).all()
    prior_returned = {pid: qty(Decimal(str(total_q))) for pid, total_q in prior_rows}
    for it in payload.items:
        q = qty(it.quantity)
        if it.product_id not in received_by_prod:
            raise ValidationError("Returned product was not received on this purchase order.")
        already = prior_returned.get(it.product_id, ZERO_QTY)
        remaining_returnable = qty(received_by_prod[it.product_id] - already)
        if q > remaining_returnable:
            raise ConflictError(
                f"Return quantity ({q}) exceeds returnable received quantity "
                f"({remaining_returnable})."
            )
        prior_returned[it.product_id] = qty(already + q)
    ret = PurchaseReturn(
        organization_id=org_id,
        return_number=_gen_ref("PRET"),
        purchase_order_id=po.id,
        vendor_id=po.vendor_id,
        warehouse_id=wh_id,
        return_date=payload.return_date or org_today(tenant.organization_timezone),
        reason=payload.reason.strip(),
        status="processed",
    )
    session.add(ret)
    await session.flush()
    for it in payload.items:
        q = qty(it.quantity)
        session.add(
            PurchaseReturnItem(
                organization_id=org_id,
                purchase_return_id=ret.id,
                product_id=it.product_id,
                quantity=q,
                notes=it.notes.strip(),
            )
        )
        await apply_stock_movement(
            session,
            tenant=tenant,
            payload=InventoryMovementCreate(
                product_id=it.product_id,
                warehouse_id=wh_id,
                movement_type="return",
                quantity_delta=-q,
                reference_type="purchase_return",
                reference_id=ret.return_number,
                idempotency_key=f"pret:{ret.id.hex}:{it.product_id.hex}",
                notes=f"Return to {po.vendor.name}: {ret.reason}",
            ),
            ip_address=ip_address,
            source_module="procurement",
            commit=False,
        )
    await record_audit_event(
        session,
        action="procurement.return.create",
        entity_type="purchase_return",
        entity_id=str(ret.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"return_number": ret.return_number, "po_number": po.po_number},
    )
    await session.commit()
    return PurchaseReturnRead(
        id=ret.id,
        return_number=ret.return_number,
        purchase_order_id=po.id,
        po_number=po.po_number,
        vendor_id=po.vendor_id,
        vendor_name=po.vendor.name,
        return_date=ret.return_date,
        reason=ret.reason,
        status=ret.status,
        created_at=ret.created_at,
    )


async def list_purchase_returns(
    session: AsyncSession, *, tenant: TenantContext
) -> list[PurchaseReturnRead]:
    rows = (
        (
            await session.execute(
                select(PurchaseReturn)
                .where(PurchaseReturn.organization_id == tenant.organization_id)
                .options(
                    selectinload(PurchaseReturn.vendor),
                    selectinload(PurchaseReturn.purchase_order),
                )
                .order_by(PurchaseReturn.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return [
        PurchaseReturnRead(
            id=r.id,
            return_number=r.return_number,
            purchase_order_id=r.purchase_order_id,
            po_number=r.purchase_order.po_number,
            vendor_id=r.vendor_id,
            vendor_name=r.vendor.name,
            return_date=r.return_date,
            reason=r.reason,
            status=r.status,
            created_at=r.created_at,
        )
        for r in rows
    ]


# ---- Supply Chain Visibility ----


async def get_supply_chain_overview(
    session: AsyncSession, *, tenant: TenantContext
) -> SupplyChainOverviewRead:
    org_id = tenant.organization_id
    today = org_today(tenant.organization_timezone)
    pos = (
        (
            await session.execute(
                select(PurchaseOrder)
                .where(
                    PurchaseOrder.organization_id == org_id,
                    PurchaseOrder.status.in_(["approved", "partially_received"]),
                )
                .options(selectinload(PurchaseOrder.items))
            )
        )
        .scalars()
        .all()
    )
    delayed = sum(
        1 for p in pos if p.expected_delivery_date is not None and p.expected_delivery_date < today
    )
    incoming_units = ZERO_QTY
    for p in pos:
        for i in p.items:
            rem = qty(i.quantity - i.received_qty)
            if rem > ZERO_QTY:
                incoming_units = qty(incoming_units + rem)
    in_transit = int(
        (
            await session.execute(
                select(func.count(SupplyChainShipment.id)).where(
                    SupplyChainShipment.organization_id == org_id,
                    SupplyChainShipment.status.in_(["in_transit", "delayed"]),
                )
            )
        ).scalar_one()
    )
    active_tr = int(
        (
            await session.execute(
                select(func.count(WarehouseTransfer.id)).where(
                    WarehouseTransfer.organization_id == org_id,
                    WarehouseTransfer.status.in_(["requested", "approved", "dispatched"]),
                )
            )
        ).scalar_one()
    )
    open_exc = int(
        (
            await session.execute(
                select(func.count(SupplyChainException.id)).where(
                    SupplyChainException.organization_id == org_id,
                    SupplyChainException.status != "resolved",
                )
            )
        ).scalar_one()
    )
    inv_items = await get_inventory_items_health(session, tenant=tenant)
    low_skus = sum(1 for i in inv_items if i.below_reorder)
    return SupplyChainOverviewRead(
        open_purchase_orders=len(pos),
        delayed_purchase_orders=delayed,
        incoming_units_on_order=incoming_units,
        in_transit_shipments=in_transit,
        low_stock_skus=low_skus,
        active_warehouse_transfers=active_tr,
        open_exceptions=open_exc,
        tracking_disclaimer=TRACKING_DISCLAIMER,
    )


async def list_shipments(
    session: AsyncSession, *, tenant: TenantContext
) -> list[SupplyChainShipmentRead]:
    rows = (
        (
            await session.execute(
                select(SupplyChainShipment)
                .where(SupplyChainShipment.organization_id == tenant.organization_id)
                .options(selectinload(SupplyChainShipment.purchase_order))
                .order_by(SupplyChainShipment.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return [
        SupplyChainShipmentRead(
            id=s.id,
            shipment_ref=s.shipment_ref,
            purchase_order_id=s.purchase_order_id,
            po_number=s.purchase_order.po_number if s.purchase_order else None,
            carrier_name=s.carrier_name,
            tracking_number=s.tracking_number,
            tracking_source=s.tracking_source,
            status=s.status,
            expected_date=s.expected_date,
            delivered_date=s.delivered_date,
            notes=s.notes,
            created_at=s.created_at,
        )
        for s in rows
    ]


async def create_shipment(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: SupplyChainShipmentCreate,
    ip_address: str,
) -> SupplyChainShipmentRead:
    org_id = tenant.organization_id
    po_num: str | None = None
    if payload.purchase_order_id is not None:
        po = (
            await session.execute(
                select(PurchaseOrder).where(
                    PurchaseOrder.id == payload.purchase_order_id,
                    PurchaseOrder.organization_id == org_id,
                )
            )
        ).scalar_one_or_none()
        if po is None:
            raise ValidationError("Purchase order does not belong to this organization.")
        po_num = po.po_number
    s = SupplyChainShipment(
        organization_id=org_id,
        shipment_ref=_gen_ref("SHP"),
        purchase_order_id=payload.purchase_order_id,
        carrier_name=payload.carrier_name.strip(),
        tracking_number=payload.tracking_number.strip(),
        tracking_source="internal_manual",
        status=payload.status,
        expected_date=payload.expected_date,
        notes=payload.notes.strip(),
    )
    session.add(s)
    await session.flush()
    await record_audit_event(
        session,
        action="supply_chain.shipment.create",
        entity_type="supply_chain_shipment",
        entity_id=str(s.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"ref": s.shipment_ref, "status": s.status},
    )
    await session.commit()
    return SupplyChainShipmentRead(
        id=s.id,
        shipment_ref=s.shipment_ref,
        purchase_order_id=s.purchase_order_id,
        po_number=po_num,
        carrier_name=s.carrier_name,
        tracking_number=s.tracking_number,
        tracking_source=s.tracking_source,
        status=s.status,
        expected_date=s.expected_date,
        delivered_date=s.delivered_date,
        notes=s.notes,
        created_at=s.created_at,
    )


async def update_shipment(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    shipment_id: uuid.UUID,
    payload: SupplyChainShipmentUpdate,
    ip_address: str,
) -> SupplyChainShipmentRead:
    s = (
        await session.execute(
            select(SupplyChainShipment)
            .where(
                SupplyChainShipment.id == shipment_id,
                SupplyChainShipment.organization_id == tenant.organization_id,
            )
            .options(selectinload(SupplyChainShipment.purchase_order))
        )
    ).scalar_one_or_none()
    if s is None:
        raise NotFoundError("Shipment was not found.")
    s.status = payload.status
    if payload.delivered_date is not None:
        s.delivered_date = payload.delivered_date
    if payload.notes is not None:
        s.notes = payload.notes.strip()
    await record_audit_event(
        session,
        action="supply_chain.shipment.update",
        entity_type="supply_chain_shipment",
        entity_id=str(s.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"ref": s.shipment_ref, "status": s.status},
    )
    await session.commit()
    return SupplyChainShipmentRead(
        id=s.id,
        shipment_ref=s.shipment_ref,
        purchase_order_id=s.purchase_order_id,
        po_number=s.purchase_order.po_number if s.purchase_order else None,
        carrier_name=s.carrier_name,
        tracking_number=s.tracking_number,
        tracking_source=s.tracking_source,
        status=s.status,
        expected_date=s.expected_date,
        delivered_date=s.delivered_date,
        notes=s.notes,
        created_at=s.created_at,
    )


async def list_exceptions(
    session: AsyncSession, *, tenant: TenantContext
) -> list[SupplyChainExceptionRead]:
    rows = (
        (
            await session.execute(
                select(SupplyChainException)
                .where(SupplyChainException.organization_id == tenant.organization_id)
                .order_by(SupplyChainException.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return [SupplyChainExceptionRead.model_validate(r, from_attributes=True) for r in rows]


async def create_exception(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: SupplyChainExceptionCreate,
    ip_address: str,
) -> SupplyChainExceptionRead:
    org_id = tenant.organization_id
    if payload.purchase_order_id is not None:
        po_ok = (
            await session.execute(
                select(PurchaseOrder.id).where(
                    PurchaseOrder.id == payload.purchase_order_id,
                    PurchaseOrder.organization_id == org_id,
                )
            )
        ).scalar_one_or_none()
        if po_ok is None:
            raise ValidationError("Purchase order does not belong to this organization.")
    if payload.product_id is not None:
        prod_ok = (
            await session.execute(
                select(ERPProduct.id).where(
                    ERPProduct.id == payload.product_id,
                    ERPProduct.organization_id == org_id,
                )
            )
        ).scalar_one_or_none()
        if prod_ok is None:
            raise ValidationError("Product does not belong to this organization.")
    exc = SupplyChainException(
        organization_id=org_id,
        exception_type=payload.exception_type,
        severity=payload.severity,
        title=payload.title.strip(),
        description=payload.description.strip(),
        purchase_order_id=payload.purchase_order_id,
        product_id=payload.product_id,
        status="open",
    )
    session.add(exc)
    await session.flush()
    await record_audit_event(
        session,
        action="supply_chain.exception.create",
        entity_type="supply_chain_exception",
        entity_id=str(exc.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"type": exc.exception_type, "severity": exc.severity},
    )
    await session.commit()
    await session.refresh(exc)
    return SupplyChainExceptionRead.model_validate(exc, from_attributes=True)


async def resolve_exception(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    exception_id: uuid.UUID,
    payload: SupplyChainExceptionResolve,
    ip_address: str,
) -> SupplyChainExceptionRead:
    exc = (
        await session.execute(
            select(SupplyChainException).where(
                SupplyChainException.id == exception_id,
                SupplyChainException.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if exc is None:
        raise NotFoundError("Supply chain exception was not found.")
    exc.status = payload.status
    exc.resolution_notes = payload.resolution_notes.strip()
    if payload.status == "resolved":
        exc.resolved_at = datetime.now(UTC)
    await record_audit_event(
        session,
        action=f"supply_chain.exception.{exc.status}",
        entity_type="supply_chain_exception",
        entity_id=str(exc.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"status": exc.status},
    )
    await session.commit()
    await session.refresh(exc)
    return SupplyChainExceptionRead.model_validate(exc, from_attributes=True)
