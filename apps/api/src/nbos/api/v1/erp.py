"""ERP Core REST API router."""

from __future__ import annotations

import uuid
from datetime import date, timedelta

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, require_module, require_permission
from nbos.core.errors import ConflictError
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.common import PaginatedResponse
from nbos.schemas.erp import (
    ERPCustomerCreate,
    ERPCustomerDetailRead,
    ERPCustomerRead,
    ERPCustomerUpdate,
    ERPDepartmentCreate,
    ERPDepartmentRead,
    ERPInventoryMovementRead,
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
from nbos.schemas.finance import (
    FinanceInvoiceCreate,
    FinanceInvoiceDetailRead,
    FinanceInvoiceItemCreate,
)
from nbos.services._helpers import org_today
from nbos.services.erp_service import (
    adjust_product_stock,
    can_view_product_cost,
    create_customer,
    create_department,
    create_product,
    create_purchase,
    create_sale,
    create_vendor,
    get_customer_detail,
    get_erp_summary,
    get_product_detail,
    get_sale_detail,
    get_sale_detail_with_projects,
    get_vendor_detail,
    list_customers,
    list_departments,
    list_inventory_movements,
    list_products,
    list_purchases,
    list_sales,
    list_vendors,
    to_product_read,
    update_customer,
    update_product,
    update_purchase,
    update_sale,
    update_vendor,
)
from nbos.services.finance_service import create_invoice

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/erp",
    tags=["ERP Core"],
    dependencies=[Depends(require_module("erp_core"))],
)


@router.get("/summary", response_model=ERPOverviewSummary)
async def erp_summary_endpoint(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    tenant: TenantContext = Depends(require_permission("erp_core.read")),
    session: AsyncSession = Depends(get_db_session),
) -> ERPOverviewSummary:
    return await get_erp_summary(
        session, tenant=tenant, date_from=date_from, date_to=date_to
    )


@router.get("/departments", response_model=list[ERPDepartmentRead])
async def list_departments_endpoint(
    tenant: TenantContext = Depends(require_permission("erp_core.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[ERPDepartmentRead]:
    rows = await list_departments(session, tenant=tenant)
    return [ERPDepartmentRead.model_validate(r, from_attributes=True) for r in rows]


@router.post(
    "/departments",
    response_model=ERPDepartmentRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_department_endpoint(
    payload: ERPDepartmentCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("erp_core.write")),
    session: AsyncSession = Depends(get_db_session),
) -> ERPDepartmentRead:
    dept = await create_department(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
    return ERPDepartmentRead.model_validate(dept, from_attributes=True)


@router.get("/products", response_model=PaginatedResponse[ERPProductRead])
async def list_products_endpoint(
    item_type: str | None = Query(default=None, pattern=r"^(product|service)$"),
    category: str | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("erp_core.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[ERPProductRead]:
    rows, total = await list_products(
        session,
        tenant=tenant,
        item_type=item_type,
        category=category,
        is_active=is_active,
        search=search,
        limit=limit,
        offset=offset,
    )
    include_cost = can_view_product_cost(tenant)
    return PaginatedResponse(
        items=[to_product_read(r, include_cost=include_cost) for r in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post(
    "/products",
    response_model=ERPProductRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_product_endpoint(
    payload: ERPProductCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("erp_core.write")),
    session: AsyncSession = Depends(get_db_session),
) -> ERPProductRead:
    product = await create_product(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
    return to_product_read(product, include_cost=can_view_product_cost(tenant))


@router.get("/products/{product_id}", response_model=ERPProductDetailRead)
async def get_product_endpoint(
    product_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("erp_core.read")),
    session: AsyncSession = Depends(get_db_session),
) -> ERPProductDetailRead:
    return await get_product_detail(session, tenant=tenant, product_id=product_id)


@router.patch("/products/{product_id}", response_model=ERPProductRead)
async def update_product_endpoint(
    product_id: uuid.UUID,
    payload: ERPProductUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("erp_core.write")),
    session: AsyncSession = Depends(get_db_session),
) -> ERPProductRead:
    product = await update_product(
        session,
        tenant=tenant,
        product_id=product_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return to_product_read(product, include_cost=can_view_product_cost(tenant))


@router.post("/products/{product_id}/adjust-stock", response_model=ERPProductRead)
async def adjust_stock_endpoint(
    product_id: uuid.UUID,
    payload: ERPStockAdjustmentCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("erp_core.write")),
    session: AsyncSession = Depends(get_db_session),
) -> ERPProductRead:
    product = await adjust_product_stock(
        session,
        tenant=tenant,
        product_id=product_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return to_product_read(product, include_cost=can_view_product_cost(tenant))


@router.get(
    "/products/{product_id}/movements",
    response_model=list[ERPInventoryMovementRead],
)
async def list_movements_endpoint(
    product_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("erp_core.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[ERPInventoryMovementRead]:
    rows = await list_inventory_movements(
        session, tenant=tenant, product_id=product_id
    )
    return [
        ERPInventoryMovementRead.model_validate(r, from_attributes=True) for r in rows
    ]


@router.get("/customers", response_model=PaginatedResponse[ERPCustomerRead])
async def list_customers_endpoint(
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("erp_core.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[ERPCustomerRead]:
    rows, total = await list_customers(
        session,
        tenant=tenant,
        status=status_filter,
        search=search,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(
        items=[ERPCustomerRead.model_validate(r, from_attributes=True) for r in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post(
    "/customers",
    response_model=ERPCustomerRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_customer_endpoint(
    payload: ERPCustomerCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("erp_core.write")),
    session: AsyncSession = Depends(get_db_session),
) -> ERPCustomerRead:
    cust = await create_customer(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
    return ERPCustomerRead.model_validate(cust, from_attributes=True)


@router.get("/customers/{customer_id}", response_model=ERPCustomerDetailRead)
async def get_customer_endpoint(
    customer_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("erp_core.read")),
    session: AsyncSession = Depends(get_db_session),
) -> ERPCustomerDetailRead:
    return await get_customer_detail(session, tenant=tenant, customer_id=customer_id)


@router.patch("/customers/{customer_id}", response_model=ERPCustomerRead)
async def update_customer_endpoint(
    customer_id: uuid.UUID,
    payload: ERPCustomerUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("erp_core.write")),
    session: AsyncSession = Depends(get_db_session),
) -> ERPCustomerRead:
    cust = await update_customer(
        session,
        tenant=tenant,
        customer_id=customer_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return ERPCustomerRead.model_validate(cust, from_attributes=True)


@router.get("/vendors", response_model=PaginatedResponse[ERPVendorRead])
async def list_vendors_endpoint(
    status_filter: str | None = Query(default=None, alias="status"),
    category: str | None = Query(default=None),
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("erp_core.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[ERPVendorRead]:
    rows, total = await list_vendors(
        session,
        tenant=tenant,
        status=status_filter,
        category=category,
        search=search,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(
        items=[ERPVendorRead.model_validate(r, from_attributes=True) for r in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post(
    "/vendors",
    response_model=ERPVendorRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_vendor_endpoint(
    payload: ERPVendorCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("erp_core.write")),
    session: AsyncSession = Depends(get_db_session),
) -> ERPVendorRead:
    vendor = await create_vendor(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
    return ERPVendorRead.model_validate(vendor, from_attributes=True)


@router.get("/vendors/{vendor_id}", response_model=ERPVendorDetailRead)
async def get_vendor_endpoint(
    vendor_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("erp_core.read")),
    session: AsyncSession = Depends(get_db_session),
) -> ERPVendorDetailRead:
    return await get_vendor_detail(session, tenant=tenant, vendor_id=vendor_id)


@router.patch("/vendors/{vendor_id}", response_model=ERPVendorRead)
async def update_vendor_endpoint(
    vendor_id: uuid.UUID,
    payload: ERPVendorUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("erp_core.write")),
    session: AsyncSession = Depends(get_db_session),
) -> ERPVendorRead:
    vendor = await update_vendor(
        session,
        tenant=tenant,
        vendor_id=vendor_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return ERPVendorRead.model_validate(vendor, from_attributes=True)


@router.get("/sales", response_model=PaginatedResponse[ERPSaleRead])
async def list_sales_endpoint(
    status_filter: str | None = Query(default=None, alias="status"),
    customer_id: uuid.UUID | None = Query(default=None),
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("erp_core.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[ERPSaleRead]:
    rows, total = await list_sales(
        session,
        tenant=tenant,
        status=status_filter,
        customer_id=customer_id,
        search=search,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=rows, total=total, limit=limit, offset=offset)


@router.post(
    "/sales",
    response_model=ERPSaleRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_sale_endpoint(
    payload: ERPSaleCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("erp_core.write")),
    session: AsyncSession = Depends(get_db_session),
) -> ERPSaleRead:
    return await create_sale(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/sales/{sale_id}", response_model=ERPSaleDetailRead)
async def get_sale_endpoint(
    sale_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("erp_core.read")),
    session: AsyncSession = Depends(get_db_session),
) -> ERPSaleDetailRead:
    return await get_sale_detail_with_projects(session, tenant=tenant, sale_id=sale_id)


@router.patch("/sales/{sale_id}", response_model=ERPSaleRead)
async def update_sale_endpoint(
    sale_id: uuid.UUID,
    payload: ERPSaleUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("erp_core.write")),
    session: AsyncSession = Depends(get_db_session),
) -> ERPSaleRead:
    return await update_sale(
        session,
        tenant=tenant,
        sale_id=sale_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.post(
    "/sales/{sale_id}/create-invoice",
    response_model=FinanceInvoiceDetailRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(require_module("finance")),
        Depends(require_permission("erp_core.read")),
    ],
)
async def create_invoice_from_sale_endpoint(
    sale_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("finance.write")),
    session: AsyncSession = Depends(get_db_session),
) -> FinanceInvoiceDetailRead:
    sale = await get_sale_detail(session, tenant=tenant, sale_id=sale_id)
    if sale.status == "cancelled":
        raise ConflictError("Cancelled sales cannot be invoiced.")
    if sale.financial_status in {"invoiced", "paid"}:
        raise ConflictError("This sale has already been invoiced.")

    desc = sale.product_name or f"ERP Sale {sale.reference_number}"
    today = org_today(tenant.organization_timezone)
    return await create_invoice(
        session,
        tenant=tenant,
        payload=FinanceInvoiceCreate(
            customer_id=sale.customer_id,
            erp_sale_id=sale.id,
            issue_date=today,
            due_date=today + timedelta(days=30),
            status="issued",
            notes=f"Generated from ERP sale {sale.reference_number}",
            items=[
                FinanceInvoiceItemCreate(
                    product_id=sale.product_id,
                    description=desc,
                    quantity=sale.quantity,
                    unit_price=sale.unit_price,
                )
            ],
        ),
        ip_address=get_client_ip(request),
    )


@router.get("/purchases", response_model=PaginatedResponse[ERPPurchaseRead])
async def list_purchases_endpoint(
    status_filter: str | None = Query(default=None, alias="status"),
    vendor_id: uuid.UUID | None = Query(default=None),
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("erp_core.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[ERPPurchaseRead]:
    rows, total = await list_purchases(
        session,
        tenant=tenant,
        status=status_filter,
        vendor_id=vendor_id,
        search=search,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=rows, total=total, limit=limit, offset=offset)


@router.post(
    "/purchases",
    response_model=ERPPurchaseRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_purchase_endpoint(
    payload: ERPPurchaseCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("erp_core.write")),
    session: AsyncSession = Depends(get_db_session),
) -> ERPPurchaseRead:
    return await create_purchase(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.patch("/purchases/{purchase_id}", response_model=ERPPurchaseRead)
async def update_purchase_endpoint(
    purchase_id: uuid.UUID,
    payload: ERPPurchaseUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("erp_core.write")),
    session: AsyncSession = Depends(get_db_session),
) -> ERPPurchaseRead:
    return await update_purchase(
        session,
        tenant=tenant,
        purchase_id=purchase_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
