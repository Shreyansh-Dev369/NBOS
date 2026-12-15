"""Finance service: Decimal-safe ledger, server-computed invoices, payments, CSV & PDF export."""

from __future__ import annotations

import csv
import io
import uuid
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import func, select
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
    FinanceCategoryCreate,
    FinanceInvoiceCreate,
    FinanceInvoiceDetailRead,
    FinanceInvoiceItemRead,
    FinanceInvoiceRead,
    FinanceMonthlyTrend,
    FinancePaymentCreate,
    FinancePaymentRead,
    FinanceSummaryRead,
    FinanceTransactionCreate,
    FinanceTransactionRead,
    FinanceTransactionUpdate,
)
from nbos.services.audit_service import record_audit_event

_DEFAULT_CATEGORIES: tuple[tuple[str, str], ...] = (
    ("Sales Revenue", "income"),
    ("Service Fees", "income"),
    ("Operating Expenses", "expense"),
    ("Vendor Purchases", "expense"),
    ("Payroll & Contractors", "expense"),
)


def _money(val: Decimal) -> Decimal:
    return val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _qty(val: Decimal) -> Decimal:
    return val.quantize(Decimal("0.001"), rounding=ROUND_HALF_UP)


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


async def create_category(
    session: AsyncSession, *, tenant: TenantContext, payload: FinanceCategoryCreate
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
    if date_from:
        filters.append(FinanceTransaction.transaction_date >= date_from)
    if date_to:
        filters.append(FinanceTransaction.transaction_date <= date_to)
    if search and search.strip():
        filters.append(FinanceTransaction.description.ilike(f"%{search.strip()}%"))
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

    tx = FinanceTransaction(
        organization_id=tenant.organization_id,
        kind=payload.kind,
        category_id=payload.category_id,
        amount=_money(payload.amount),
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
        tx.amount = _money(payload.amount)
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
    date_from: date | None = None,
    date_to: date | None = None,
) -> str:
    rows, _ = await list_transactions(
        session,
        tenant=tenant,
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
                r.kind,
                r.category_name or "",
                r.description,
                r.customer_name or "",
                r.vendor_name or "",
                r.currency,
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


def _to_invoice_read(inv: FinanceInvoice) -> FinanceInvoiceRead:
    today = date.today()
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
        is_overdue=_is_invoice_overdue(inv, today),
        subtotal_amount=inv.subtotal_amount,
        discount_amount=inv.discount_amount,
        tax_amount=inv.tax_amount,
        total_amount=inv.total_amount,
        amount_paid=inv.amount_paid,
        balance_due=inv.balance_due,
        notes=inv.notes,
        created_at=inv.created_at,
    )


async def list_invoices(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    status: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[FinanceInvoiceRead], int]:
    stmt = (
        select(FinanceInvoice)
        .where(FinanceInvoice.organization_id == tenant.organization_id)
        .options(selectinload(FinanceInvoice.customer))
    )
    count_stmt = select(func.count(FinanceInvoice.id)).where(
        FinanceInvoice.organization_id == tenant.organization_id
    )
    if status:
        stmt = stmt.where(FinanceInvoice.status == status)
        count_stmt = count_stmt.where(FinanceInvoice.status == status)

    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (
        await session.execute(
            stmt.order_by(FinanceInvoice.issue_date.desc(), FinanceInvoice.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
    ).scalars().all()
    return [_to_invoice_read(r) for r in rows], total


async def create_invoice(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: FinanceInvoiceCreate,
    ip_address: str,
) -> FinanceInvoiceDetailRead:
    if payload.due_date < payload.issue_date:
        raise ValidationError("Invoice due date cannot precede issue date.")

    customer = await TenantScopedRepository(session, ERPCustomer).get_by_id(
        tenant, payload.customer_id
    )
    if customer is None:
        raise ValidationError("Customer does not belong to this organization.")

    if payload.erp_sale_id is not None:
        sale = await TenantScopedRepository(session, ERPSaleRecord).get_by_id(
            tenant, payload.erp_sale_id
        )
        if sale is None:
            raise ValidationError("Referenced ERP sale does not belong to this organization.")
        sale.financial_status = "invoiced"

    # Server-side line item and invoice total computation (never trust client totals)
    subtotal = Decimal("0.00")
    total_tax = Decimal("0.00")
    computed_items: list[FinanceInvoiceItem] = []

    for item in payload.items:
        if (
            item.product_id is not None
            and await TenantScopedRepository(session, ERPProduct).get_by_id(
                tenant, item.product_id
            )
            is None
        ):
            raise ValidationError("Referenced product does not belong to this organization.")
        qty = _qty(item.quantity)
        unit_price = _money(item.unit_price)
        line_sub = _money(qty * unit_price)
        line_tax = _money(line_sub * (item.tax_rate_percent / Decimal("100")))
        line_tot = _money(line_sub + line_tax)
        subtotal = _money(subtotal + line_sub)
        total_tax = _money(total_tax + line_tax)
        computed_items.append(
            FinanceInvoiceItem(
                organization_id=tenant.organization_id,
                product_id=item.product_id,
                description=item.description.strip(),
                quantity=qty,
                unit_price=unit_price,
                tax_rate_percent=item.tax_rate_percent,
                line_subtotal=line_sub,
                line_tax=line_tax,
                line_total=line_tot,
            )
        )

    discount = _money(payload.discount_amount)
    gross = _money(subtotal + total_tax)
    if discount > gross:
        raise ValidationError("Invoice discount cannot exceed subtotal plus tax.")
    total_amount = _money(gross - discount)

    existing_count = int(
        (
            await session.execute(
                select(func.count(FinanceInvoice.id)).where(
                    FinanceInvoice.organization_id == tenant.organization_id
                )
            )
        ).scalar_one()
    )
    inv_number = f"INV-{existing_count + 1:04d}"

    invoice = FinanceInvoice(
        organization_id=tenant.organization_id,
        invoice_number=inv_number,
        customer_id=customer.id,
        erp_sale_id=payload.erp_sale_id,
        issue_date=payload.issue_date,
        due_date=payload.due_date,
        currency=payload.currency.upper(),
        status=payload.status,
        subtotal_amount=subtotal,
        discount_amount=discount,
        tax_amount=total_tax,
        total_amount=total_amount,
        amount_paid=Decimal("0.00"),
        balance_due=total_amount,
        notes=payload.notes.strip(),
        created_by_user_id=tenant.user_id,
    )
    session.add(invoice)
    await session.flush()

    for line in computed_items:
        line.invoice_id = invoice.id
        session.add(line)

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
    await session.commit()
    return await get_invoice_detail(session, tenant=tenant, invoice_id=invoice.id)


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

    base = _to_invoice_read(inv)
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
    inv = await TenantScopedRepository(session, FinanceInvoice).get_by_id(
        tenant, invoice_id
    )
    if inv is None:
        raise NotFoundError("Invoice was not found.")
    if inv.status != "draft":
        raise ConflictError(f"Only draft invoices can be issued (current: {inv.status}).")
    inv.status = "issued"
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
) -> FinanceInvoiceDetailRead:
    inv = await TenantScopedRepository(session, FinanceInvoice).get_by_id(
        tenant, invoice_id
    )
    if inv is None:
        raise NotFoundError("Invoice was not found.")
    if inv.amount_paid > Decimal("0.00"):
        raise ConflictError("Cannot void an invoice that already has recorded payments.")
    inv.status = "void"
    inv.balance_due = Decimal("0.00")
    await record_audit_event(
        session,
        action="finance.invoice.void",
        entity_type="finance_invoice",
        entity_id=str(inv.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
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
    inv = await TenantScopedRepository(session, FinanceInvoice).get_by_id(
        tenant, invoice_id
    )
    if inv is None:
        raise NotFoundError("Invoice was not found.")
    if inv.status in {"draft", "void"}:
        raise ConflictError(f"Cannot record payment on a '{inv.status}' invoice.")

    pay_amt = _money(payload.amount)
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
        notes=payload.notes.strip(),
        recorded_by_user_id=tenant.user_id,
    )
    session.add(payment)

    inv.amount_paid = _money(inv.amount_paid + pay_amt)
    inv.balance_due = _money(inv.total_amount - inv.amount_paid)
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
    await session.commit()
    return await get_invoice_detail(session, tenant=tenant, invoice_id=inv.id)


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

    total_income = _money(
        sum((t.amount for t in txs if t.kind == "income"), Decimal("0.00"))
    )
    total_expenses = _money(
        sum((t.amount for t in txs if t.kind == "expense"), Decimal("0.00"))
    )

    monthly_map: dict[str, dict[str, Decimal]] = {}
    for t in txs:
        ym = t.transaction_date.strftime("%Y-%m")
        bucket = monthly_map.setdefault(
            ym, {"income": Decimal("0.00"), "expense": Decimal("0.00")}
        )
        if t.kind == "income":
            bucket["income"] = _money(bucket["income"] + t.amount)
        else:
            bucket["expense"] = _money(bucket["expense"] + t.amount)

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

    today = date.today()
    active_invs = [i for i in invs if i.status not in {"draft", "void"}]
    total_invoiced = _money(
        sum((i.total_amount for i in active_invs), Decimal("0.00"))
    )
    cash_received = _money(
        sum((i.amount_paid for i in active_invs), Decimal("0.00"))
    )
    outstanding_balance = _money(
        sum((i.balance_due for i in active_invs), Decimal("0.00"))
    )
    paid_count = sum(1 for i in active_invs if i.status == "paid")
    overdue_count = sum(
        1
        for i in active_invs
        if i.status != "paid" and i.balance_due > Decimal("0.00") and i.due_date < today
    )

    return FinanceSummaryRead(
        total_income=total_income,
        total_expenses=total_expenses,
        net_operating_difference=_money(total_income - total_expenses),
        total_invoiced=total_invoiced,
        cash_received=cash_received,
        outstanding_balance=outstanding_balance,
        paid_invoices_count=paid_count,
        overdue_invoices_count=overdue_count,
        monthly_trends=trends,
    )


def _pdf_escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def render_invoice_pdf_bytes(invoice: FinanceInvoiceDetailRead, org_name: str) -> bytes:
    """Render a minimal valid PDF 1.4 invoice document without native external dependencies."""
    lines = [
        f"{org_name} - INVOICE {invoice.invoice_number}",
        f"Customer: {invoice.customer_name}",
        f"Issue Date: {invoice.issue_date.isoformat()}    Due Date: {invoice.due_date.isoformat()}",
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
