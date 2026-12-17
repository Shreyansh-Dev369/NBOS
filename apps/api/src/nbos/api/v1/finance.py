"""Finance REST API router: categories, ledger, invoices, payments, AR reports, CSV & PDF."""

from __future__ import annotations

import uuid
from datetime import date

from fastapi import APIRouter, Body, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, require_module, require_permission
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.common import PaginatedResponse
from nbos.schemas.finance import (
    FinanceCategoryCreate,
    FinanceCategoryRead,
    FinanceInvoiceCreate,
    FinanceInvoiceDetailRead,
    FinanceInvoiceRead,
    FinanceInvoiceUpdate,
    FinanceInvoiceVoidRequest,
    FinancePaymentCreate,
    FinancePaymentHistoryRead,
    FinanceReceivablesReportRead,
    FinanceSummaryRead,
    FinanceTransactionCreate,
    FinanceTransactionRead,
    FinanceTransactionUpdate,
)
from nbos.services.finance_service import (
    create_category,
    create_invoice,
    create_transaction,
    delete_draft_invoice,
    export_transactions_csv,
    get_finance_summary,
    get_invoice_detail,
    get_receivables_report,
    issue_invoice,
    list_categories,
    list_invoices,
    list_payments,
    list_transactions,
    record_invoice_payment,
    render_invoice_pdf_bytes,
    sync_overdue_invoice_notifications,
    update_draft_invoice,
    update_transaction,
    void_invoice,
)

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/finance",
    tags=["Finance"],
    dependencies=[Depends(require_module("finance"))],
)


@router.get("/summary", response_model=FinanceSummaryRead)
async def finance_summary_endpoint(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    tenant: TenantContext = Depends(require_permission("finance.read")),
    session: AsyncSession = Depends(get_db_session),
) -> FinanceSummaryRead:
    return await get_finance_summary(
        session, tenant=tenant, date_from=date_from, date_to=date_to
    )


@router.get("/reports/receivables", response_model=FinanceReceivablesReportRead)
async def finance_receivables_report_endpoint(
    tenant: TenantContext = Depends(require_permission("finance.read")),
    session: AsyncSession = Depends(get_db_session),
) -> FinanceReceivablesReportRead:
    return await get_receivables_report(session, tenant=tenant)


@router.get("/categories", response_model=list[FinanceCategoryRead])
async def list_categories_endpoint(
    tenant: TenantContext = Depends(require_permission("finance.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[FinanceCategoryRead]:
    rows = await list_categories(session, tenant=tenant)
    return [FinanceCategoryRead.model_validate(r, from_attributes=True) for r in rows]


@router.post(
    "/categories",
    response_model=FinanceCategoryRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_category_endpoint(
    payload: FinanceCategoryCreate,
    tenant: TenantContext = Depends(require_permission("finance.write")),
    session: AsyncSession = Depends(get_db_session),
) -> FinanceCategoryRead:
    cat = await create_category(session, tenant=tenant, payload=payload)
    return FinanceCategoryRead.model_validate(cat, from_attributes=True)


@router.get("/transactions", response_model=PaginatedResponse[FinanceTransactionRead])
async def list_transactions_endpoint(
    kind: str | None = Query(default=None, pattern=r"^(income|expense)$"),
    customer_id: uuid.UUID | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("finance.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[FinanceTransactionRead]:
    rows, total = await list_transactions(
        session,
        tenant=tenant,
        kind=kind,
        customer_id=customer_id,
        date_from=date_from,
        date_to=date_to,
        search=search,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=rows, total=total, limit=limit, offset=offset)


@router.post(
    "/transactions",
    response_model=FinanceTransactionRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_transaction_endpoint(
    payload: FinanceTransactionCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("finance.write")),
    session: AsyncSession = Depends(get_db_session),
) -> FinanceTransactionRead:
    return await create_transaction(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.patch("/transactions/{transaction_id}", response_model=FinanceTransactionRead)
async def update_transaction_endpoint(
    transaction_id: uuid.UUID,
    payload: FinanceTransactionUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("finance.write")),
    session: AsyncSession = Depends(get_db_session),
) -> FinanceTransactionRead:
    return await update_transaction(
        session,
        tenant=tenant,
        transaction_id=transaction_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.get("/export/transactions.csv")
async def export_transactions_csv_endpoint(
    kind: str | None = Query(default=None, pattern=r"^(income|expense)$"),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    tenant: TenantContext = Depends(require_permission("finance.read")),
    session: AsyncSession = Depends(get_db_session),
) -> Response:
    csv_body = await export_transactions_csv(
        session, tenant=tenant, kind=kind, date_from=date_from, date_to=date_to
    )
    return Response(
        content=csv_body,
        media_type="text/csv",
        headers={
            "Content-Disposition": 'attachment; filename="nbos-transactions.csv"'
        },
    )


@router.get("/payments", response_model=PaginatedResponse[FinancePaymentHistoryRead])
async def list_payments_endpoint(
    customer_id: uuid.UUID | None = Query(default=None),
    method: str | None = Query(default=None),
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("finance.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[FinancePaymentHistoryRead]:
    rows, total = await list_payments(
        session,
        tenant=tenant,
        customer_id=customer_id,
        method=method,
        search=search,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=rows, total=total, limit=limit, offset=offset)


@router.get("/invoices", response_model=PaginatedResponse[FinanceInvoiceRead])
async def list_invoices_endpoint(
    status_filter: str | None = Query(default=None, alias="status"),
    customer_id: uuid.UUID | None = Query(default=None),
    overdue_only: bool = Query(default=False),
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("finance.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[FinanceInvoiceRead]:
    rows, total = await list_invoices(
        session,
        tenant=tenant,
        status=status_filter,
        customer_id=customer_id,
        overdue_only=overdue_only,
        search=search,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=rows, total=total, limit=limit, offset=offset)


@router.post("/notifications/sync-overdue")
async def sync_overdue_notifications_endpoint(
    tenant: TenantContext = Depends(require_permission("finance.write")),
    session: AsyncSession = Depends(get_db_session),
) -> dict[str, int]:
    created = await sync_overdue_invoice_notifications(session, tenant=tenant)
    return {"created_alerts": created}


@router.post(
    "/invoices",
    response_model=FinanceInvoiceDetailRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_invoice_endpoint(
    payload: FinanceInvoiceCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("finance.write")),
    session: AsyncSession = Depends(get_db_session),
) -> FinanceInvoiceDetailRead:
    return await create_invoice(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/invoices/{invoice_id}", response_model=FinanceInvoiceDetailRead)
async def get_invoice_endpoint(
    invoice_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("finance.read")),
    session: AsyncSession = Depends(get_db_session),
) -> FinanceInvoiceDetailRead:
    return await get_invoice_detail(session, tenant=tenant, invoice_id=invoice_id)


@router.patch("/invoices/{invoice_id}", response_model=FinanceInvoiceDetailRead)
async def update_draft_invoice_endpoint(
    invoice_id: uuid.UUID,
    payload: FinanceInvoiceUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("finance.write")),
    session: AsyncSession = Depends(get_db_session),
) -> FinanceInvoiceDetailRead:
    return await update_draft_invoice(
        session,
        tenant=tenant,
        invoice_id=invoice_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.delete("/invoices/{invoice_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_draft_invoice_endpoint(
    invoice_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("finance.delete")),
    session: AsyncSession = Depends(get_db_session),
) -> Response:
    await delete_draft_invoice(
        session,
        tenant=tenant,
        invoice_id=invoice_id,
        ip_address=get_client_ip(request),
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/invoices/{invoice_id}/issue", response_model=FinanceInvoiceDetailRead)
async def issue_invoice_endpoint(
    invoice_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("finance.write")),
    session: AsyncSession = Depends(get_db_session),
) -> FinanceInvoiceDetailRead:
    return await issue_invoice(
        session, tenant=tenant, invoice_id=invoice_id, ip_address=get_client_ip(request)
    )


@router.post("/invoices/{invoice_id}/void", response_model=FinanceInvoiceDetailRead)
async def void_invoice_endpoint(
    invoice_id: uuid.UUID,
    request: Request,
    payload: FinanceInvoiceVoidRequest | None = Body(default=None),
    tenant: TenantContext = Depends(require_permission("finance.approve")),
    session: AsyncSession = Depends(get_db_session),
) -> FinanceInvoiceDetailRead:
    return await void_invoice(
        session,
        tenant=tenant,
        invoice_id=invoice_id,
        ip_address=get_client_ip(request),
        reason=payload.reason if payload else "",
    )


@router.post(
    "/invoices/{invoice_id}/payments",
    response_model=FinanceInvoiceDetailRead,
    status_code=status.HTTP_201_CREATED,
)
async def record_payment_endpoint(
    invoice_id: uuid.UUID,
    payload: FinancePaymentCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("finance.write")),
    session: AsyncSession = Depends(get_db_session),
) -> FinanceInvoiceDetailRead:
    return await record_invoice_payment(
        session,
        tenant=tenant,
        invoice_id=invoice_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.get("/invoices/{invoice_id}/pdf")
async def download_invoice_pdf_endpoint(
    invoice_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("finance.read")),
    session: AsyncSession = Depends(get_db_session),
) -> Response:
    inv = await get_invoice_detail(session, tenant=tenant, invoice_id=invoice_id)
    pdf_bytes = render_invoice_pdf_bytes(inv, tenant.organization_name)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{inv.invoice_number}.pdf"'
        },
    )
