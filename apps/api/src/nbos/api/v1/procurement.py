"""Procurement & Supplier Management API router."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, File, Form, Request, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, require_module_and_permission
from nbos.core.config import Settings, get_settings
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.procurement import (
    ApprovalDecisionRequest,
    GoodsReceiptCreate,
    GoodsReceiptRead,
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
)
from nbos.services.procurement_service import (
    approve_purchase_order,
    create_purchase_order,
    create_purchase_request,
    create_purchase_return,
    create_quotation,
    create_rfq,
    create_supplier_invoice,
    decide_purchase_request,
    download_supplier_document,
    list_goods_receipts,
    list_purchase_orders,
    list_purchase_requests,
    list_purchase_returns,
    list_quotations,
    list_rfqs,
    list_supplier_documents,
    list_supplier_invoices,
    list_supplier_profiles,
    reconcile_supplier_invoice,
    record_goods_receipt,
    select_quotation,
    submit_purchase_request,
    update_supplier_profile,
    upload_supplier_document,
)

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/procurement",
    tags=["Procurement"],
)


@router.get("/suppliers", response_model=list[SupplierPerformanceRead])
async def list_suppliers_endpoint(
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.read")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> list[SupplierPerformanceRead]:
    return await list_supplier_profiles(session, tenant=tenant)


@router.patch("/suppliers/{vendor_id}", response_model=dict[str, object])
async def update_supplier_endpoint(
    vendor_id: uuid.UUID,
    payload: SupplierProfileUpdate,
    request: Request,
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.write")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> dict[str, object]:
    v = await update_supplier_profile(
        session,
        tenant=tenant,
        vendor_id=vendor_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return {"id": str(v.id), "vendor_code": v.vendor_code, "supplier_tier": v.supplier_tier}


@router.get("/suppliers/{vendor_id}/documents", response_model=list[SupplierDocumentRead])
async def list_supplier_docs_endpoint(
    vendor_id: uuid.UUID,
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.read")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> list[SupplierDocumentRead]:
    return await list_supplier_documents(session, tenant=tenant, vendor_id=vendor_id)


@router.post(
    "/suppliers/{vendor_id}/documents",
    response_model=SupplierDocumentRead,
    status_code=status.HTTP_201_CREATED,
)
async def upload_supplier_doc_endpoint(
    vendor_id: uuid.UUID,
    request: Request,
    file: UploadFile = File(...),
    title: str = Form(default=""),
    category: str = Form(default="contract"),
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.write")
    ),
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> SupplierDocumentRead:
    data = await file.read()
    return await upload_supplier_document(
        session,
        settings=settings,
        tenant=tenant,
        vendor_id=vendor_id,
        title=title,
        category=category,
        filename=file.filename or "document.pdf",
        content_type=file.content_type,
        payload=data,
        ip_address=get_client_ip(request),
    )


@router.get("/supplier-documents/{document_id}/download")
async def download_supplier_doc_endpoint(
    document_id: uuid.UUID,
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.read")
    ),
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> Response:
    doc, data = await download_supplier_document(
        session, settings=settings, tenant=tenant, document_id=document_id
    )
    return Response(
        content=data,
        media_type=doc.mime_type,
        headers={
            "Content-Disposition": f'attachment; filename="{doc.filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/purchase-requests", response_model=list[PurchaseRequestRead])
async def list_prs_endpoint(
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.read")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> list[PurchaseRequestRead]:
    return await list_purchase_requests(session, tenant=tenant)


@router.post(
    "/purchase-requests",
    response_model=PurchaseRequestRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_pr_endpoint(
    payload: PurchaseRequestCreate,
    request: Request,
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.write")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> PurchaseRequestRead:
    return await create_purchase_request(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.post("/purchase-requests/{pr_id}/submit", response_model=PurchaseRequestRead)
async def submit_pr_endpoint(
    pr_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.write")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> PurchaseRequestRead:
    return await submit_purchase_request(
        session, tenant=tenant, pr_id=pr_id, ip_address=get_client_ip(request)
    )


@router.post("/purchase-requests/{pr_id}/decide", response_model=PurchaseRequestRead)
async def decide_pr_endpoint(
    pr_id: uuid.UUID,
    payload: ApprovalDecisionRequest,
    request: Request,
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.approve")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> PurchaseRequestRead:
    return await decide_purchase_request(
        session, tenant=tenant, pr_id=pr_id, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/rfqs", response_model=list[RFQRead])
async def list_rfqs_endpoint(
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.read")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> list[RFQRead]:
    return await list_rfqs(session, tenant=tenant)


@router.post("/rfqs", response_model=RFQRead, status_code=status.HTTP_201_CREATED)
async def create_rfq_endpoint(
    payload: RFQCreate,
    request: Request,
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.write")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> RFQRead:
    return await create_rfq(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/quotations", response_model=list[SupplierQuotationRead])
async def list_quotations_endpoint(
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.read")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> list[SupplierQuotationRead]:
    return await list_quotations(session, tenant=tenant)


@router.post(
    "/quotations",
    response_model=SupplierQuotationRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_quotation_endpoint(
    payload: SupplierQuotationCreate,
    request: Request,
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.write")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> SupplierQuotationRead:
    return await create_quotation(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.post("/quotations/{quotation_id}/select", response_model=SupplierQuotationRead)
async def select_quotation_endpoint(
    quotation_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.approve")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> SupplierQuotationRead:
    return await select_quotation(
        session,
        tenant=tenant,
        quotation_id=quotation_id,
        ip_address=get_client_ip(request),
    )


@router.get("/purchase-orders", response_model=list[PurchaseOrderRead])
async def list_pos_endpoint(
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.read")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> list[PurchaseOrderRead]:
    return await list_purchase_orders(session, tenant=tenant)


@router.post(
    "/purchase-orders",
    response_model=PurchaseOrderRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_po_endpoint(
    payload: PurchaseOrderCreate,
    request: Request,
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.write")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> PurchaseOrderRead:
    return await create_purchase_order(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.post("/purchase-orders/{po_id}/approve", response_model=PurchaseOrderRead)
async def approve_po_endpoint(
    po_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.approve")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> PurchaseOrderRead:
    return await approve_purchase_order(
        session, tenant=tenant, po_id=po_id, ip_address=get_client_ip(request)
    )


@router.get("/goods-receipts", response_model=list[GoodsReceiptRead])
async def list_grns_endpoint(
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.read")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> list[GoodsReceiptRead]:
    return await list_goods_receipts(session, tenant=tenant)


@router.post(
    "/goods-receipts",
    response_model=GoodsReceiptRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_grn_endpoint(
    payload: GoodsReceiptCreate,
    request: Request,
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.write")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> GoodsReceiptRead:
    return await record_goods_receipt(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/supplier-invoices", response_model=list[SupplierInvoiceRead])
async def list_sup_inv_endpoint(
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.read")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> list[SupplierInvoiceRead]:
    return await list_supplier_invoices(session, tenant=tenant)


@router.post(
    "/supplier-invoices",
    response_model=SupplierInvoiceRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_sup_inv_endpoint(
    payload: SupplierInvoiceCreate,
    request: Request,
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.write")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> SupplierInvoiceRead:
    return await create_supplier_invoice(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.post("/supplier-invoices/{invoice_id}/reconcile", response_model=SupplierInvoiceRead)
async def reconcile_sup_inv_endpoint(
    invoice_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.approve")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> SupplierInvoiceRead:
    return await reconcile_supplier_invoice(
        session, tenant=tenant, invoice_id=invoice_id, ip_address=get_client_ip(request)
    )


@router.get("/returns", response_model=list[PurchaseReturnRead])
async def list_returns_endpoint(
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.read")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> list[PurchaseReturnRead]:
    return await list_purchase_returns(session, tenant=tenant)


@router.post(
    "/returns",
    response_model=PurchaseReturnRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_return_endpoint(
    payload: PurchaseReturnCreate,
    request: Request,
    tenant: TenantContext = Depends(
        require_module_and_permission("procurement", "procurement.write")
    ),
    session: AsyncSession = Depends(get_db_session),
) -> PurchaseReturnRead:
    return await create_purchase_return(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
