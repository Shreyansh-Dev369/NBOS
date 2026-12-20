"""Finance service: Decimal ledger, invoices, payments, AR reports, CSV & PDF export."""

from __future__ import annotations

import csv
import io
import re
import uuid
from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.core.errors import ConflictError, NotFoundError, ValidationError
from nbos.db.models import (
    ERPCustomer,
    ERPProduct,
    ERPPurchaseRecord,
    ERPSaleRecord,
    ERPVendor,
    FinanceCategory,
    FinanceInvoice,
    FinanceInvoiceItem,
    FinancePayment,
    FinanceTransaction,
)
from nbos.db.repository import TenantContext, TenantScopedRepository
from nbos.schemas.finance import (
    FinanceAgingBucketRead,
    FinanceCategoryCreate,
    FinanceInvoiceCreate,
    FinanceInvoiceDetailRead,
    FinanceInvoiceItemCreate,
    FinanceInvoiceItemRead,
    FinanceInvoiceRead,
    FinanceInvoiceUpdate,
    FinanceMonthlyTrend,
    FinancePaymentCreate,
    FinancePaymentHistoryRead,
    FinancePaymentRead,
    FinanceReceivablesCustomerSummary,
    FinanceReceivablesReportRead,
    FinanceSummaryRead,
    FinanceTransactionCreate,
    FinanceTransactionRead,
    FinanceTransactionUpdate,
)
from nbos.services._helpers import escape_like, money, org_today, qty
from nbos.services.audit_service import record_audit_event
from nbos.services.notification_service import notify_users_with_permission
from nbos.services.workflow_service import dispatch_workflow_event

_DEFAULT_CATEGORIES: tuple[tuple[str, str], ...] = (
    ("Sales Revenue", "income"),
    ("Service Fees", "income"),
    ("Operating Expenses", "expense"),
    ("Vendor Purchases", "expense"),
    ("Payroll & Contractors", "expense"),
)
_INV_NUM_RE = re.compile(r"^INV-(\d+)$")


async def ensure_default_categories(
    session: AsyncSession, *, organization_id: uuid.UUID
) -> list[FinanceCategory]:
    existing = (
        await session.execute(
            select(FinanceCategory)
            .where(FinanceCategory.organization_id == organization_id)
            .order_by(FinanceCategory.kind.asc(), FinanceCategory.name.asc())
        )
    ).scalars().all()
    if existing:
        return list(existing)

    for name, kind in _DEFAULT_CATEGORIES:
        session.add(
            FinanceCategory(
                organization_id=organization_id,
                name=name,
                kind=kind,
                is_system=True,
            )
        )
    await session.flush()
    return list(
        (
            await session.execute(
                select(FinanceCategory)
                .where(FinanceCategory.organization_id == organization_id)
                .order_by(FinanceCategory.kind.asc(), FinanceCategory.name.asc())
            )
        )
        .scalars()
        .all()
    )


async def list_categories(
    session: AsyncSession, *, tenant: TenantContext
) -> list[FinanceCategory]:
    cats = await ensure_default_categories(
        session, organization_id=tenant.organization_id
    )
    await session.commit()
    return cats


_CSV_FORMULA_PREFIXES: tuple[str, ...] = ("=", "+", "-", "@", "\t", "\r")


def _sanitize_csv_cell(value: str | None) -> str:
    text = value or ""
    if text and text.lstrip().startswith(_CSV_FORMULA_PREFIXES):
        return "'" + text
    return text


async def create_category(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: FinanceCategoryCreate,
    ip_address: str = "",
) -> FinanceCategory:
    name = payload.name.strip()
    existing = (
        await session.execute(
            select(FinanceCategory).where(
                FinanceCategory.organization_id == tenant.organization_id,
                FinanceCategory.kind == payload.kind,
                FinanceCategory.name == name,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError(f"Category '{name}' already exists for {payload.kind}.")
    cat = FinanceCategory(
        organization_id=tenant.organization_id,
        name=name,
        kind=payload.kind,
        is_system=False,
    )
    session.add(cat)
    await session.flush()
    await record_audit_event(
        session,
        action="finance.category.create",
        entity_type="finance_category",
        entity_id=str(cat.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"name": cat.name, "kind": cat.kind},
    )
    await session.commit()
    await session.refresh(cat)
    return cat


def _to_tx_read(tx: FinanceTransaction) -> FinanceTransactionRead:
    return FinanceTransactionRead(
        id=tx.id,
        organization_id=tx.organization_id,
        kind=tx.kind,
        category_id=tx.category_id,
        category_name=tx.category.name if tx.category else None,
        amount=tx.amount,
        currency=tx.currency,
        transaction_date=tx.transaction_date,
        description=tx.description,
        customer_id=tx.customer_id,
        customer_name=tx.customer.name if tx.customer else None,
        vendor_id=tx.vendor_id,
        vendor_name=tx.vendor.name if tx.vendor else None,
        invoice_id=tx.invoice_id,
        created_at=tx.created_at,
    )


async def list_transactions(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    kind: str | None = None,
    customer_id: uuid.UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[FinanceTransactionRead], int]:
    stmt = (
        select(FinanceTransaction)
        .where(FinanceTransaction.organization_id == tenant.organization_id)
        .options(
            selectinload(FinanceTransaction.category),
            selectinload(FinanceTransaction.customer),
            selectinload(FinanceTransaction.vendor),
        )
    )
    count_stmt = select(func.count(FinanceTransaction.id)).where(
        FinanceTransaction.organization_id == tenant.organization_id
    )
    filters = []
    if kind:
        filters.append(FinanceTransaction.kind == kind)
    if customer_id is not None:
        filters.append(FinanceTransaction.customer_id == customer_id)
    if date_from:
        filters.append(FinanceTransaction.transaction_date >= date_from)
    if date_to:
        filters.append(FinanceTransaction.transaction_date <= date_to)
    if search and search.strip():
        pat = f"%{escape_like(search.strip())}%"
        filters.append(FinanceTransaction.description.ilike(pat, escape="\\"))
    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (
        await session.execute(
            stmt.order_by(
                FinanceTransaction.transaction_date.desc(),
                FinanceTransaction.created_at.desc(),
            )
            .limit(limit)
            .offset(offset)
        )
    ).scalars().all()
    return [_to_tx_read(r) for r in rows], total


async def create_transaction(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: FinanceTransactionCreate,
    ip_address: str,
) -> FinanceTransactionRead:
    if payload.category_id is not None:
        cat = await TenantScopedRepository(session, FinanceCategory).get_by_id(
            tenant, payload.category_id
        )
        if cat is None:
            raise ValidationError("Category does not belong to this organization.")
        if cat.kind != payload.kind:
            raise ValidationError(
                f"Category '{cat.name}' belongs to '{cat.kind}', not '{payload.kind}'."
            )

    if (
        payload.customer_id is not None
        and await TenantScopedRepository(session, ERPCustomer).get_by_id(
            tenant, payload.customer_id
        )
        is None
    ):
        raise ValidationError("Customer does not belong to this organization.")

    if (
        payload.vendor_id is not None
        and await TenantScopedRepository(session, ERPVendor).get_by_id(
            tenant, payload.vendor_id
        )
        is None
    ):
        raise ValidationError("Vendor does not belong to this organization.")

    if payload.erp_purchase_id is not None:
        purchase = await TenantScopedRepository(session, ERPPurchaseRecord).get_by_id(
            tenant, payload.erp_purchase_id
        )
        if purchase is None:
            raise ValidationError("Purchase record does not belong to this organization.")
        purchase.financial_status = "recorded"

    if payload.erp_sale_id is not None:
        sale = await TenantScopedRepository(session, ERPSaleRecord).get_by_id(
            tenant, payload.erp_sale_id
        )
        if sale is None:
            raise ValidationError("Sales record does not belong to this organization.")

    tx = FinanceTransaction(
        organization_id=tenant.organization_id,
        kind=payload.kind,
        category_id=payload.category_id,
        amount=money(payload.amount),
        currency=payload.currency.upper(),
        transaction_date=payload.transaction_date,
        description=payload.description.strip(),
        customer_id=payload.customer_id,
        vendor_id=payload.vendor_id,
        erp_sale_id=payload.erp_sale_id,
        erp_purchase_id=payload.erp_purchase_id,
        created_by_user_id=tenant.user_id,
    )
    session.add(tx)
    await session.flush()

    await record_audit_event(
        session,
        action="finance.transaction.create",
        entity_type="finance_transaction",
        entity_id=str(tx.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"kind": tx.kind, "amount": str(tx.amount)},
    )
    await session.commit()
    loaded = (
        await session.execute(
            select(FinanceTransaction)
            .where(FinanceTransaction.id == tx.id)
            .options(
                selectinload(FinanceTransaction.category),
                selectinload(FinanceTransaction.customer),
                selectinload(FinanceTransaction.vendor),
            )
        )
    ).scalar_one()
    return _to_tx_read(loaded)


async def update_transaction(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    transaction_id: uuid.UUID,
    payload: FinanceTransactionUpdate,
    ip_address: str,
) -> FinanceTransactionRead:
    tx = await TenantScopedRepository(session, FinanceTransaction).get_by_id(
        tenant, transaction_id
    )
    if tx is None:
        raise NotFoundError("Transaction was not found.")
    if tx.invoice_id is not None:
        raise ConflictError(
            "Payment-linked invoice transactions cannot be edited directly."
        )

    if payload.category_id is not None:
        cat = await TenantScopedRepository(session, FinanceCategory).get_by_id(
            tenant, payload.category_id
        )
        if cat is None or cat.kind != tx.kind:
            raise ValidationError("Invalid category for this transaction.")
        tx.category_id = cat.id
    if payload.amount is not None:
        tx.amount = money(payload.amount)
    if payload.transaction_date is not None:
        tx.transaction_date = payload.transaction_date
    if payload.description is not None:
        tx.description = payload.description.strip()

    await record_audit_event(
        session,
        action="finance.transaction.update",
        entity_type="finance_transaction",
        entity_id=str(tx.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
    )
    await session.commit()
    loaded = (
        await session.execute(
            select(FinanceTransaction)
            .where(FinanceTransaction.id == tx.id)
            .options(
                selectinload(FinanceTransaction.category),
                selectinload(FinanceTransaction.customer),
                selectinload(FinanceTransaction.vendor),
            )
        )
    ).scalar_one()
    return _to_tx_read(loaded)


async def export_transactions_csv(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    kind: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> str:
    rows, _ = await list_transactions(
        session,
        tenant=tenant,
        kind=kind,
        date_from=date_from,
        date_to=date_to,
        limit=2000,
        offset=0,
    )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        ["Date", "Kind", "Category", "Description", "Customer", "Vendor", "Currency", "Amount"]
    )
    for r in rows:
        writer.writerow(
            [
                r.transaction_date.isoformat(),
                _sanitize_csv_cell(r.kind),
                _sanitize_csv_cell(r.category_name),
                _sanitize_csv_cell(r.description),
                _sanitize_csv_cell(r.customer_name),
                _sanitize_csv_cell(r.vendor_name),
                _sanitize_csv_cell(r.currency),
                str(r.amount),
            ]
        )
    return buf.getvalue()


# ---- Invoices & Payments ----


def _is_invoice_overdue(inv: FinanceInvoice, today: date) -> bool:
    return (
        inv.status not in {"paid", "void", "draft"}
        and inv.balance_due > Decimal("0.00")
        and inv.due_date < today
    )


def _to_invoice_read(inv: FinanceInvoice, *, today: date | None = None) -> FinanceInvoiceRead:
    as_of = today or date.today()
    return FinanceInvoiceRead(
        id=inv.id,
        organization_id=inv.organization_id,
        invoice_number=inv.invoice_number,
        customer_id=inv.customer_id,
        customer_name=inv.customer.name,
        erp_sale_id=inv.erp_sale_id,
        issue_date=inv.issue_date,
        due_date=inv.due_date,
        currency=inv.currency,
        status=inv.status,
        payment_terms=inv.payment_terms,
        is_overdue=_is_invoice_overdue(inv, as_of),
        subtotal_amount=inv.subtotal_amount,
        discount_amount=inv.discount_amount,
        tax_amount=inv.tax_amount,
        total_amount=inv.total_amount,
        amount_paid=inv.amount_paid,
        balance_due=inv.balance_due,
        notes=inv.notes,
        sent_at=inv.sent_at,
        void_reason=inv.void_reason,
        voided_at=inv.voided_at,
        created_at=inv.created_at,
    )


async def _compute_invoice_lines(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    items: list[FinanceInvoiceItemCreate],
    discount_amount: Decimal,
) -> tuple[Decimal, Decimal, Decimal, Decimal, list[FinanceInvoiceItem]]:
    """Compute authoritative server-side Decimal line & invoice totals."""
    subtotal = Decimal("0.00")
    total_tax = Decimal("0.00")
    computed_items: list[FinanceInvoiceItem] = []

    for item in items:
        if (
            item.product_id is not None
            and await TenantScopedRepository(session, ERPProduct).get_by_id(
                tenant, item.product_id
            )
            is None
        ):
            raise ValidationError("Referenced product does not belong to this organization.")
        q_val = qty(item.quantity)
        unit_price = money(item.unit_price)
        line_sub = money(q_val * unit_price)
        line_tax = money(line_sub * (item.tax_rate_percent / Decimal("100")))
        line_tot = money(line_sub + line_tax)
        subtotal = money(subtotal + line_sub)
        total_tax = money(total_tax + line_tax)
        computed_items.append(
            FinanceInvoiceItem(
                organization_id=tenant.organization_id,
                product_id=item.product_id,
                description=item.description.strip(),
                quantity=q_val,
                unit_price=unit_price,
                tax_rate_percent=money(item.tax_rate_percent),
                line_subtotal=line_sub,
                line_tax=line_tax,
                line_total=line_tot,
            )
        )

    discount = money(discount_amount)
    gross = money(subtotal + total_tax)
    if discount > gross:
        raise ValidationError("Invoice discount cannot exceed subtotal plus tax.")
    total_amount = money(gross - discount)
    return subtotal, discount, total_tax, total_amount, computed_items


async def _next_invoice_number(
    session: AsyncSession, *, organization_id: uuid.UUID
) -> str:
    nums = (
        await session.execute(
            select(FinanceInvoice.invoice_number).where(
                FinanceInvoice.organization_id == organization_id
            )
        )
    ).scalars().all()
    max_seq = 0
    for n in nums:
        m = _INV_NUM_RE.match(n)
        if m:
            max_seq = max(max_seq, int(m.group(1)))
    return f"INV-{max_seq + 1:04d}"


async def list_invoices(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    status: str | None = None,
    customer_id: uuid.UUID | None = None,
    overdue_only: bool = False,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[FinanceInvoiceRead], int]:
    stmt = (
        select(FinanceInvoice)
        .outerjoin(ERPCustomer, FinanceInvoice.customer_id == ERPCustomer.id)
        .where(FinanceInvoice.organization_id == tenant.organization_id)
        .options(selectinload(FinanceInvoice.customer))
    )
    count_stmt = (
        select(func.count(FinanceInvoice.id))
        .outerjoin(ERPCustomer, FinanceInvoice.customer_id == ERPCustomer.id)
        .where(FinanceInvoice.organization_id == tenant.organization_id)
    )
    filters = []
    if status:
        filters.append(FinanceInvoice.status == status)
    if customer_id is not None:
        filters.append(FinanceInvoice.customer_id == customer_id)
    today = org_today(tenant.organization_timezone)
    if overdue_only:
        filters.extend(
            [
                FinanceInvoice.status.notin_(["paid", "void", "draft"]),
                FinanceInvoice.balance_due > Decimal("0.00"),
                FinanceInvoice.due_date < today,
            ]
        )
    if search and search.strip():
        pat = f"%{escape_like(search.strip())}%"
        filters.append(
            or_(
                FinanceInvoice.invoice_number.ilike(pat, escape="\\"),
                FinanceInvoice.notes.ilike(pat, escape="\\"),
                ERPCustomer.name.ilike(pat, escape="\\"),
            )
        )
    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (
        await session.execute(
            stmt.order_by(FinanceInvoice.issue_date.desc(), FinanceInvoice.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
    ).scalars().all()
    return [_to_invoice_read(r, today=today) for r in rows], total


async def create_invoice(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: FinanceInvoiceCreate,
    ip_address: str,
    commit: bool = True,
) -> FinanceInvoiceDetailRead:
    if payload.due_date < payload.issue_date:
        raise ValidationError("Invoice due date cannot precede issue date.")

    customer = await TenantScopedRepository(session, ERPCustomer).get_by_id(
        tenant, payload.customer_id
    )
    if customer is None:
        raise ValidationError("Customer does not belong to this organization.")

    if payload.erp_sale_id is not None:
        sale = (
            await session.execute(
                select(ERPSaleRecord)
                .where(
                    ERPSaleRecord.id == payload.erp_sale_id,
                    ERPSaleRecord.organization_id == tenant.organization_id,
                )
                .with_for_update()
            )
        ).scalar_one_or_none()
        if sale is None:
            raise ValidationError("Referenced ERP sale does not belong to this organization.")
        if sale.customer_id != payload.customer_id:
            raise ValidationError("Referenced ERP sale belongs to a different customer.")
        if sale.status == "cancelled":
            raise ConflictError("Cancelled sales cannot be invoiced.")
        if sale.financial_status in {"invoiced", "paid"}:
            raise ConflictError("This ERP sale has already been invoiced.")
        sale.financial_status = "invoiced"

    subtotal, discount, total_tax, total_amount, computed_items = await _compute_invoice_lines(
        session,
        tenant=tenant,
        items=payload.items,
        discount_amount=payload.discount_amount,
    )
    now_utc = datetime.now(UTC)
    inv_number = ""
    invoice: FinanceInvoice | None = None
    for attempt in range(3):
        inv_number = await _next_invoice_number(
            session, organization_id=tenant.organization_id
        )
        candidate = FinanceInvoice(
            organization_id=tenant.organization_id,
            invoice_number=inv_number,
            customer_id=customer.id,
            erp_sale_id=payload.erp_sale_id,
            issue_date=payload.issue_date,
            due_date=payload.due_date,
            currency=payload.currency.upper(),
            status=payload.status,
            payment_terms=payload.payment_terms.strip() or "Net 30",
            subtotal_amount=subtotal,
            discount_amount=discount,
            tax_amount=total_tax,
            total_amount=total_amount,
            amount_paid=Decimal("0.00"),
            balance_due=total_amount,
            notes=payload.notes.strip(),
            sent_at=now_utc if payload.status == "issued" else None,
            sent_by_user_id=tenant.user_id if payload.status == "issued" else None,
            created_by_user_id=tenant.user_id,
        )
        try:
            async with session.begin_nested():
                session.add(candidate)
                await session.flush()
            invoice = candidate
            break
        except IntegrityError as exc:
            msg = str(exc).lower()
            if attempt < 2 and (
                "uq_finance_inv_org_num" in msg or "invoice_number" in msg
            ):
                continue
            raise
    if invoice is None:  # pragma: no cover - guarded by re-raise above
        raise ConflictError("Could not allocate a unique invoice number; retry request.")

    for line in computed_items:
        line.invoice_id = invoice.id
        session.add(line)

    if payload.status == "issued":
        await notify_users_with_permission(
            session,
            organization_id=tenant.organization_id,
            permission_code="finance.approve",
            exclude_user_id=tenant.user_id,
            category="finance",
            title=f"Invoice {inv_number} issued",
            body=f"{customer.name} · {invoice.currency} {invoice.total_amount}",
            action_url=f"/app/finance/invoices/{invoice.id}",
        )
        if (
            invoice.due_date < org_today(tenant.organization_timezone)
            and invoice.balance_due > Decimal("0.00")
        ):
            await notify_users_with_permission(
                session,
                organization_id=tenant.organization_id,
                permission_code="finance.read",
                exclude_user_id=None,
                category="finance",
                title=f"Invoice {inv_number} is overdue",
                body=f"{customer.name} · Due {invoice.due_date.isoformat()}",
                action_url=f"/app/finance/invoices/{invoice.id}",
            )

    await record_audit_event(
        session,
        action="finance.invoice.create",
        entity_type="finance_invoice",
        entity_id=str(invoice.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"invoice_number": inv_number, "total_amount": str(total_amount)},
    )
    await dispatch_workflow_event(
        session,
        organization_id=tenant.organization_id,
        event_type="invoice.created",
        event_id=f"invoice.created:{invoice.id}",
        payload={
            "invoice_id": str(invoice.id),
            "invoice_number": inv_number,
            "total_amount": str(total_amount),
            "currency": invoice.currency,
            "status": invoice.status,
        },
        tenant=tenant,
    )
    if commit:
        await session.commit()
    else:
        await session.flush()
    return await get_invoice_detail(session, tenant=tenant, invoice_id=invoice.id)


async def update_draft_invoice(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    invoice_id: uuid.UUID,
    payload: FinanceInvoiceUpdate,
    ip_address: str,
) -> FinanceInvoiceDetailRead:
    """Strictly allow editing draft invoices only; finalized invoices remain immutable."""
    inv = (
        await session.execute(
            select(FinanceInvoice)
            .where(
                FinanceInvoice.id == invoice_id,
                FinanceInvoice.organization_id == tenant.organization_id,
            )
            .options(selectinload(FinanceInvoice.items))
        )
    ).scalar_one_or_none()
    if inv is None:
        raise NotFoundError("Invoice was not found.")
    if inv.status != "draft":
        raise ConflictError(
            f"Finalized invoices cannot be modified (current status: '{inv.status}'). "
            "Use voiding or an approved adjustment workflow instead."
        )

    if payload.customer_id is not None:
        cust = await TenantScopedRepository(session, ERPCustomer).get_by_id(
            tenant, payload.customer_id
        )
        if cust is None:
            raise ValidationError("Customer does not belong to this organization.")
        inv.customer_id = cust.id

    next_issue = payload.issue_date or inv.issue_date
    next_due = payload.due_date or inv.due_date
    if next_due < next_issue:
        raise ValidationError("Invoice due date cannot precede issue date.")
    inv.issue_date = next_issue
    inv.due_date = next_due

    if payload.currency is not None:
        inv.currency = payload.currency.upper()
    if payload.payment_terms is not None:
        inv.payment_terms = payload.payment_terms.strip() or "Net 30"
    if payload.notes is not None:
        inv.notes = payload.notes.strip()

    discount = (
        money(payload.discount_amount)
        if payload.discount_amount is not None
        else inv.discount_amount
    )

    if payload.items is not None:
        subtotal, discount, total_tax, total_amount, new_lines = (
            await _compute_invoice_lines(
                session,
                tenant=tenant,
                items=payload.items,
                discount_amount=discount,
            )
        )
        for existing_item in list(inv.items):
            await session.delete(existing_item)
        await session.flush()
        for line in new_lines:
            line.invoice_id = inv.id
            session.add(line)
        inv.subtotal_amount = subtotal
        inv.tax_amount = total_tax
        inv.discount_amount = discount
        inv.total_amount = total_amount
        inv.balance_due = total_amount
    elif payload.discount_amount is not None:
        gross = money(inv.subtotal_amount + inv.tax_amount)
        if discount > gross:
            raise ValidationError("Invoice discount cannot exceed subtotal plus tax.")
        inv.discount_amount = discount
        inv.total_amount = money(gross - discount)
        inv.balance_due = inv.total_amount

    await record_audit_event(
        session,
        action="finance.invoice.update",
        entity_type="finance_invoice",
        entity_id=str(inv.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"invoice_number": inv.invoice_number, "total_amount": str(inv.total_amount)},
    )
    await session.commit()
    return await get_invoice_detail(session, tenant=tenant, invoice_id=inv.id)


async def delete_draft_invoice(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    invoice_id: uuid.UUID,
    ip_address: str,
) -> None:
    inv = await TenantScopedRepository(session, FinanceInvoice).get_by_id(
        tenant, invoice_id
    )
    if inv is None:
        raise NotFoundError("Invoice was not found.")
    if inv.status != "draft":
        raise ConflictError(
            "Only draft invoices can be deleted; finalized invoices must be voided."
        )
    if inv.erp_sale_id is not None:
        sale = await TenantScopedRepository(session, ERPSaleRecord).get_by_id(
            tenant, inv.erp_sale_id
        )
        if sale is not None:
            sale.financial_status = "unbilled"

    await record_audit_event(
        session,
        action="finance.invoice.delete",
        entity_type="finance_invoice",
        entity_id=str(inv.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"invoice_number": inv.invoice_number},
    )
    await session.delete(inv)
    await session.commit()


async def get_invoice_detail(
    session: AsyncSession, *, tenant: TenantContext, invoice_id: uuid.UUID
) -> FinanceInvoiceDetailRead:
    inv = (
        await session.execute(
            select(FinanceInvoice)
            .where(
                FinanceInvoice.id == invoice_id,
                FinanceInvoice.organization_id == tenant.organization_id,
            )
            .options(
                selectinload(FinanceInvoice.customer),
                selectinload(FinanceInvoice.items),
                selectinload(FinanceInvoice.payments),
            )
        )
    ).scalar_one_or_none()
    if inv is None:
        raise NotFoundError("Invoice was not found.")

    base = _to_invoice_read(inv, today=org_today(tenant.organization_timezone))
    return FinanceInvoiceDetailRead(
        **base.model_dump(),
        items=[
            FinanceInvoiceItemRead.model_validate(i, from_attributes=True)
            for i in inv.items
        ],
        payments=[
            FinancePaymentRead.model_validate(p, from_attributes=True)
            for p in inv.payments
        ],
    )


async def issue_invoice(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    invoice_id: uuid.UUID,
    ip_address: str,
) -> FinanceInvoiceDetailRead:
    inv = (
        await session.execute(
            select(FinanceInvoice)
            .where(
                FinanceInvoice.id == invoice_id,
                FinanceInvoice.organization_id == tenant.organization_id,
            )
            .options(selectinload(FinanceInvoice.customer))
        )
    ).scalar_one_or_none()
    if inv is None:
        raise NotFoundError("Invoice was not found.")
    if inv.status != "draft":
        raise ConflictError(f"Only draft invoices can be issued (current: {inv.status}).")
    inv.status = "issued"
    inv.sent_at = datetime.now(UTC)
    inv.sent_by_user_id = tenant.user_id

    await notify_users_with_permission(
        session,
        organization_id=tenant.organization_id,
        permission_code="finance.approve",
        exclude_user_id=tenant.user_id,
        category="finance",
        title=f"Invoice {inv.invoice_number} issued",
        body=f"{inv.customer.name} · {inv.currency} {inv.total_amount}",
        action_url=f"/app/finance/invoices/{inv.id}",
    )

    await record_audit_event(
        session,
        action="finance.invoice.issue",
        entity_type="finance_invoice",
        entity_id=str(inv.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
    )
    await session.commit()
    return await get_invoice_detail(session, tenant=tenant, invoice_id=inv.id)


async def void_invoice(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    invoice_id: uuid.UUID,
    ip_address: str,
    reason: str = "",
) -> FinanceInvoiceDetailRead:
    inv = (
        await session.execute(
            select(FinanceInvoice)
            .where(
                FinanceInvoice.id == invoice_id,
                FinanceInvoice.organization_id == tenant.organization_id,
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if inv is None:
        raise NotFoundError("Invoice was not found.")
    if inv.status == "void":
        raise ConflictError("Invoice is already void.")
    if inv.status == "draft":
        raise ConflictError("Draft invoices should be deleted rather than voided.")
    if inv.amount_paid > Decimal("0.00"):
        raise ConflictError("Cannot void an invoice that already has recorded payments.")
    inv.status = "void"
    inv.balance_due = Decimal("0.00")
    inv.void_reason = reason.strip()
    inv.voided_at = datetime.now(UTC)
    inv.voided_by_user_id = tenant.user_id
    if inv.erp_sale_id is not None:
        sale = await TenantScopedRepository(session, ERPSaleRecord).get_by_id(
            tenant, inv.erp_sale_id
        )
        if sale is not None:
            sale.financial_status = "unbilled"

    await record_audit_event(
        session,
        action="finance.invoice.void",
        entity_type="finance_invoice",
        entity_id=str(inv.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"reason": inv.void_reason},
    )
    await session.commit()
    return await get_invoice_detail(session, tenant=tenant, invoice_id=inv.id)


async def record_invoice_payment(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    invoice_id: uuid.UUID,
    payload: FinancePaymentCreate,
    ip_address: str,
) -> FinanceInvoiceDetailRead:
    stmt = select(FinanceInvoice).where(
        FinanceInvoice.id == invoice_id,
        FinanceInvoice.organization_id == tenant.organization_id,
    )
    bind = session.get_bind()
    if bind is not None and bind.dialect.name == "postgresql":
        stmt = stmt.with_for_update()

    inv = (await session.execute(stmt)).scalar_one_or_none()
    if inv is None:
        raise NotFoundError("Invoice was not found.")
    if inv.status in {"draft", "void"}:
        raise ConflictError(f"Cannot record payment on a '{inv.status}' invoice.")

    idem = payload.idempotency_key.strip() if payload.idempotency_key else None
    if idem:
        existing_idem = (
            await session.execute(
                select(FinancePayment.id).where(
                    FinancePayment.organization_id == tenant.organization_id,
                    FinancePayment.invoice_id == inv.id,
                    FinancePayment.idempotency_key == idem,
                )
            )
        ).scalar_one_or_none()
        if existing_idem is not None:
            raise ConflictError(
                "Duplicate payment submission rejected for this idempotency key."
            )

    pay_amt = money(payload.amount)
    if pay_amt > inv.balance_due:
        raise ConflictError(
            f"Payment amount ({pay_amt}) exceeds outstanding balance ({inv.balance_due})."
        )

    payment = FinancePayment(
        organization_id=tenant.organization_id,
        invoice_id=inv.id,
        amount=pay_amt,
        payment_date=payload.payment_date,
        method=payload.method,
        reference=payload.reference.strip(),
        idempotency_key=idem,
        notes=payload.notes.strip(),
        recorded_by_user_id=tenant.user_id,
    )
    session.add(payment)

    inv.amount_paid = money(inv.amount_paid + pay_amt)
    inv.balance_due = money(inv.total_amount - inv.amount_paid)
    inv.status = "paid" if inv.balance_due == Decimal("0.00") else "partially_paid"

    if inv.status == "paid" and inv.erp_sale_id is not None:
        sale = await TenantScopedRepository(session, ERPSaleRecord).get_by_id(
            tenant, inv.erp_sale_id
        )
        if sale is not None:
            sale.financial_status = "paid"

    cats = await ensure_default_categories(
        session, organization_id=tenant.organization_id
    )
    sales_cat = next((c for c in cats if c.kind == "income"), None)

    session.add(
        FinanceTransaction(
            organization_id=tenant.organization_id,
            kind="income",
            category_id=sales_cat.id if sales_cat else None,
            amount=pay_amt,
            currency=inv.currency,
            transaction_date=payload.payment_date,
            description=f"Payment for invoice {inv.invoice_number}",
            customer_id=inv.customer_id,
            erp_sale_id=inv.erp_sale_id,
            invoice_id=inv.id,
            created_by_user_id=tenant.user_id,
        )
    )

    await notify_users_with_permission(
        session,
        organization_id=tenant.organization_id,
        permission_code="finance.read",
        exclude_user_id=tenant.user_id,
        category="finance",
        title=f"Payment recorded on {inv.invoice_number}",
        body=f"{inv.currency} {pay_amt} via {payload.method.replace('_', ' ')}",
        action_url=f"/app/finance/invoices/{inv.id}",
    )

    await record_audit_event(
        session,
        action="finance.payment.record",
        entity_type="finance_invoice",
        entity_id=str(inv.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={
            "invoice_number": inv.invoice_number,
            "payment_amount": str(pay_amt),
            "balance_due": str(inv.balance_due),
        },
    )
    await dispatch_workflow_event(
        session,
        organization_id=tenant.organization_id,
        event_type="payment.recorded",
        event_id=f"payment.recorded:{payment.id}",
        payload={
            "payment_id": str(payment.id),
            "invoice_id": str(inv.id),
            "invoice_number": inv.invoice_number,
            "payment_amount": str(pay_amt),
            "balance_due": str(inv.balance_due),
            "status": inv.status,
        },
        tenant=tenant,
    )
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise ConflictError("Duplicate payment submission rejected.") from exc
    return await get_invoice_detail(session, tenant=tenant, invoice_id=inv.id)


async def list_payments(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    customer_id: uuid.UUID | None = None,
    method: str | None = None,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[FinancePaymentHistoryRead], int]:
    stmt = (
        select(FinancePayment, FinanceInvoice, ERPCustomer.name)
        .join(FinanceInvoice, FinanceInvoice.id == FinancePayment.invoice_id)
        .join(ERPCustomer, ERPCustomer.id == FinanceInvoice.customer_id)
        .where(FinancePayment.organization_id == tenant.organization_id)
    )
    count_stmt = (
        select(func.count(FinancePayment.id))
        .join(FinanceInvoice, FinanceInvoice.id == FinancePayment.invoice_id)
        .join(ERPCustomer, ERPCustomer.id == FinanceInvoice.customer_id)
        .where(FinancePayment.organization_id == tenant.organization_id)
    )
    filters = []
    if customer_id is not None:
        filters.append(FinanceInvoice.customer_id == customer_id)
    if method:
        filters.append(FinancePayment.method == method)
    if search and search.strip():
        pat = f"%{escape_like(search.strip())}%"
        filters.append(
            or_(
                FinanceInvoice.invoice_number.ilike(pat, escape="\\"),
                FinancePayment.reference.ilike(pat, escape="\\"),
                ERPCustomer.name.ilike(pat, escape="\\"),
            )
        )
    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (
        await session.execute(
            stmt.order_by(FinancePayment.payment_date.desc(), FinancePayment.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
    ).all()
    items = [
        FinancePaymentHistoryRead(
            id=pay.id,
            invoice_id=pay.invoice_id,
            invoice_number=inv.invoice_number,
            customer_id=inv.customer_id,
            customer_name=cust_name,
            amount=pay.amount,
            currency=inv.currency,
            payment_date=pay.payment_date,
            method=pay.method,
            reference=pay.reference,
            notes=pay.notes,
            created_at=pay.created_at,
        )
        for pay, inv, cust_name in rows
    ]
    return items, total


async def sync_overdue_invoice_notifications(
    session: AsyncSession, *, tenant: TenantContext
) -> int:
    """Create deduplicated in-app alerts for overdue unpaid invoices."""
    today = org_today(tenant.organization_timezone)
    rows = (
        await session.execute(
            select(FinanceInvoice)
            .where(
                FinanceInvoice.organization_id == tenant.organization_id,
                FinanceInvoice.status.notin_(["paid", "void", "draft"]),
                FinanceInvoice.balance_due > Decimal("0.00"),
                FinanceInvoice.due_date < today,
            )
            .options(selectinload(FinanceInvoice.customer))
            .order_by(FinanceInvoice.due_date.asc())
        )
    ).scalars().all()

    created = 0
    for inv in rows:
        count = await notify_users_with_permission(
            session,
            organization_id=tenant.organization_id,
            permission_code="finance.read",
            exclude_user_id=None,
            category="finance",
            title=f"Invoice {inv.invoice_number} is overdue",
            body=f"{inv.customer.name} · Balance {inv.currency} {inv.balance_due}",
            action_url=f"/app/finance/invoices/{inv.id}",
        )
        if count > 0:
            created += 1
        await dispatch_workflow_event(
            session,
            organization_id=tenant.organization_id,
            event_type="invoice.overdue",
            event_id=f"invoice.overdue:{inv.id}:{today.isoformat()}",
            payload={
                "invoice_id": str(inv.id),
                "invoice_number": inv.invoice_number,
                "customer_name": inv.customer.name,
                "balance_due": str(inv.balance_due),
                "currency": inv.currency,
            },
            tenant=tenant,
        )
    if created > 0 or rows:
        await session.commit()
    return created


async def get_receivables_report(
    session: AsyncSession, *, tenant: TenantContext
) -> FinanceReceivablesReportRead:
    today = org_today(tenant.organization_timezone)
    invs = (
        await session.execute(
            select(FinanceInvoice)
            .where(FinanceInvoice.organization_id == tenant.organization_id)
            .options(selectinload(FinanceInvoice.customer))
            .order_by(FinanceInvoice.due_date.asc())
        )
    ).scalars().all()

    status_counts: dict[str, int] = {
        "draft": 0,
        "issued": 0,
        "partially_paid": 0,
        "paid": 0,
        "void": 0,
    }
    for inv in invs:
        status_counts[inv.status] = status_counts.get(inv.status, 0) + 1

    active_invs = [i for i in invs if i.status not in {"draft", "void"}]
    total_invoiced = money(sum((i.total_amount for i in active_invs), Decimal("0.00")))
    cash_received = money(sum((i.amount_paid for i in active_invs), Decimal("0.00")))
    outstanding = money(sum((i.balance_due for i in active_invs), Decimal("0.00")))

    buckets: dict[str, list[FinanceInvoice]] = {
        "Current": [],
        "1-30 days overdue": [],
        "31-60 days overdue": [],
        "60+ days overdue": [],
    }
    overdue_invs: list[FinanceInvoice] = []
    customer_map: dict[uuid.UUID, FinanceReceivablesCustomerSummary] = {}

    for inv in active_invs:
        entry = customer_map.get(inv.customer_id)
        if entry is None:
            entry = FinanceReceivablesCustomerSummary(
                customer_id=inv.customer_id,
                customer_name=inv.customer.name,
                customer_code=inv.customer.customer_code,
                open_invoices_count=0,
                overdue_invoices_count=0,
                total_invoiced=Decimal("0.00"),
                amount_paid=Decimal("0.00"),
                outstanding_balance=Decimal("0.00"),
            )
            customer_map[inv.customer_id] = entry

        entry.total_invoiced = money(entry.total_invoiced + inv.total_amount)
        entry.amount_paid = money(entry.amount_paid + inv.amount_paid)
        entry.outstanding_balance = money(entry.outstanding_balance + inv.balance_due)

        if inv.balance_due > Decimal("0.00") and inv.status != "paid":
            entry.open_invoices_count += 1
            days_past = (today - inv.due_date).days
            if days_past <= 0:
                buckets["Current"].append(inv)
            else:
                overdue_invs.append(inv)
                entry.overdue_invoices_count += 1
                if days_past <= 30:
                    buckets["1-30 days overdue"].append(inv)
                elif days_past <= 60:
                    buckets["31-60 days overdue"].append(inv)
                else:
                    buckets["60+ days overdue"].append(inv)

    aging_buckets = [
        FinanceAgingBucketRead(
            bucket=name,
            invoices_count=len(rows),
            total_balance=money(sum((r.balance_due for r in rows), Decimal("0.00"))),
        )
        for name, rows in buckets.items()
    ]
    overdue_receivables = money(
        sum((r.balance_due for r in overdue_invs), Decimal("0.00"))
    )
    customer_balances = sorted(
        customer_map.values(),
        key=lambda row: row.outstanding_balance,
        reverse=True,
    )

    return FinanceReceivablesReportRead(
        as_of_date=today,
        total_invoiced=total_invoiced,
        cash_received=cash_received,
        outstanding_receivables=outstanding,
        overdue_receivables=overdue_receivables,
        overdue_invoices_count=len(overdue_invs),
        status_counts=status_counts,
        aging_buckets=aging_buckets,
        overdue_invoices=[_to_invoice_read(r, today=today) for r in overdue_invs],
        customer_balances=customer_balances,
    )


async def get_finance_summary(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    date_from: date | None = None,
    date_to: date | None = None,
) -> FinanceSummaryRead:
    org_id = tenant.organization_id
    tx_filters = [FinanceTransaction.organization_id == org_id]
    if date_from is not None:
        tx_filters.append(FinanceTransaction.transaction_date >= date_from)
    if date_to is not None:
        tx_filters.append(FinanceTransaction.transaction_date <= date_to)

    txs = (
        await session.execute(
            select(
                FinanceTransaction.kind,
                FinanceTransaction.amount,
                FinanceTransaction.transaction_date,
            ).where(*tx_filters)
        )
    ).all()

    total_income = money(
        sum((t.amount for t in txs if t.kind == "income"), Decimal("0.00"))
    )
    total_expenses = money(
        sum((t.amount for t in txs if t.kind == "expense"), Decimal("0.00"))
    )

    monthly_map: dict[str, dict[str, Decimal]] = {}
    for t in txs:
        ym = t.transaction_date.strftime("%Y-%m")
        bucket = monthly_map.setdefault(
            ym, {"income": Decimal("0.00"), "expense": Decimal("0.00")}
        )
        if t.kind == "income":
            bucket["income"] = money(bucket["income"] + t.amount)
        else:
            bucket["expense"] = money(bucket["expense"] + t.amount)

    trends = [
        FinanceMonthlyTrend(month=k, income=v["income"], expense=v["expense"])
        for k, v in sorted(monthly_map.items())
    ]

    inv_filters = [FinanceInvoice.organization_id == org_id]
    if date_from is not None:
        inv_filters.append(FinanceInvoice.issue_date >= date_from)
    if date_to is not None:
        inv_filters.append(FinanceInvoice.issue_date <= date_to)

    invs = (
        await session.execute(
            select(
                FinanceInvoice.status,
                FinanceInvoice.total_amount,
                FinanceInvoice.amount_paid,
                FinanceInvoice.balance_due,
                FinanceInvoice.due_date,
            ).where(*inv_filters)
        )
    ).all()

    today = org_today(tenant.organization_timezone)
    active_invs = [i for i in invs if i.status not in {"draft", "void"}]
    total_invoiced = money(sum((i.total_amount for i in active_invs), Decimal("0.00")))
    cash_received = money(sum((i.amount_paid for i in active_invs), Decimal("0.00")))
    outstanding_balance = money(
        sum((i.balance_due for i in active_invs), Decimal("0.00"))
    )
    paid_count = sum(1 for i in invs if i.status == "paid")
    overdue_count = sum(
        1
        for i in active_invs
        if i.status != "paid" and i.balance_due > Decimal("0.00") and i.due_date < today
    )

    return FinanceSummaryRead(
        total_income=total_income,
        total_expenses=total_expenses,
        net_operating_difference=money(total_income - total_expenses),
        total_invoiced=total_invoiced,
        cash_received=cash_received,
        outstanding_balance=outstanding_balance,
        paid_invoices_count=paid_count,
        overdue_invoices_count=overdue_count,
        draft_invoices_count=sum(1 for i in invs if i.status == "draft"),
        issued_invoices_count=sum(1 for i in invs if i.status == "issued"),
        partially_paid_invoices_count=sum(1 for i in invs if i.status == "partially_paid"),
        void_invoices_count=sum(1 for i in invs if i.status == "void"),
        monthly_trends=trends,
    )


def _pdf_escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def render_invoice_pdf_bytes(invoice: FinanceInvoiceDetailRead, org_name: str) -> bytes:
    """Render a minimal valid PDF 1.4 invoice document without native external dependencies."""
    lines = [
        f"{org_name} - INVOICE {invoice.invoice_number}",
        f"Customer: {invoice.customer_name}",
        (
            f"Issue: {invoice.issue_date.isoformat()}    "
            f"Due: {invoice.due_date.isoformat()}    Terms: {invoice.payment_terms}"
        ),
        f"Status: {invoice.status.upper()}    Currency: {invoice.currency}",
        "-" * 72,
        "ITEMS:",
    ]
    for item in invoice.items:
        row = (
            f"  {item.description[:36]:<36} "
            f"x{item.quantity} @ {item.unit_price} = {item.line_total}"
        )
        lines.append(row)
    lines.extend(
        [
            "-" * 72,
            f"Subtotal: {invoice.currency} {invoice.subtotal_amount}",
            f"Tax:      {invoice.currency} {invoice.tax_amount}",
            f"Discount: {invoice.currency} {invoice.discount_amount}",
            f"Total:    {invoice.currency} {invoice.total_amount}",
            f"Paid:     {invoice.currency} {invoice.amount_paid}",
            f"Balance:  {invoice.currency} {invoice.balance_due}",
        ]
    )

    stream_cmds = ["BT", "/F1 11 Tf", "50 760 Td", "16 TL"]
    for idx, line in enumerate(lines):
        if idx == 0:
            stream_cmds.append(f"({_pdf_escape(line)}) Tj")
        else:
            stream_cmds.append(f"T* ({_pdf_escape(line)}) Tj")
    stream_cmds.append("ET")
    stream_bytes = "\n".join(stream_cmds).encode("latin-1", errors="replace")

    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
        b"4 0 obj\n<< /Length "
        + str(len(stream_bytes)).encode("ascii")
        + b" >>\nstream\n"
        + stream_bytes
        + b"\nendstream\nendobj\n",
        b"5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n",
    ]

    out = bytearray(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for obj in objects:
        offsets.append(len(out))
        out.extend(obj)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(offsets)}\n".encode("ascii"))
    out.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    out.extend(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "ascii"
        )
    )
    return bytes(out)
