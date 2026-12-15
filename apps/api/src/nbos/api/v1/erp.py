"""ERP Core REST API router."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, require_module, require_permission
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.common import PaginatedResponse
from nbos.schemas.erp import (
    ERPCustomerCreate,
    ERPCustomerRead,
    ERPCustomerUpdate,
    ERPDepartmentCreate,
    ERPDepartmentRead,
    ERPInventoryMovementRead,
    ERPOverviewSummary,
    ERPProductCreate,
    ERPProductRead,
    ERPProductUpdate,
    ERPPurchaseCreate,
    ERPPurchaseRead,
    ERPSaleCreate,
    ERPSaleRead,
    ERPStockAdjustmentCreate,
    ERPVendorCreate,
    ERPVendorRead,
    ERPVendorUpdate,
)
from nbos.services.erp_service import (
    adjust_product_stock,
    create_customer,
    create_department,
    create_product,
    create_purchase,
    create_sale,
    create_vendor,
    get_erp_summary,
    list_customers,
    list_departments,
    list_inventory_movements,
    list_products,
    list_purchases,
    list_sales,
    list_vendors,
    update_customer,
    update_product,
    update_vendor,
)

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/erp",
    tags=["ERP Core"],
    dependencies=[Depends(require_module("erp_core"))],
)


@router.get("/summary", response_model=ERPOverviewSummary)
async def erp_summary_endpoint(
    tenant: TenantContext = Depends(require_permission("erp_core.read")),
    session: AsyncSession = Depends(get_db_session),
) -> ERPOverviewSummary:
    return await get_erp_summary(session, tenant=tenant)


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
        search=search,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(
        items=[ERPProductRead.model_validate(r, from_attributes=True) for r in rows],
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
    return ERPProductRead.model_validate(product, from_attributes=True)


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
    return ERPProductRead.model_validate(product, from_attributes=True)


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
    return ERPProductRead.model_validate(product, from_attributes=True)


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
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("erp_core.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[ERPCustomerRead]:
    rows, total = await list_customers(
        session, tenant=tenant, search=search, limit=limit, offset=offset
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
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("erp_core.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[ERPVendorRead]:
    rows, total = await list_vendors(
        session, tenant=tenant, search=search, limit=limit, offset=offset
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
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("erp_core.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[ERPSaleRead]:
    rows, total = await list_sales(session, tenant=tenant, limit=limit, offset=offset)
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


@router.get("/purchases", response_model=PaginatedResponse[ERPPurchaseRead])
async def list_purchases_endpoint(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("erp_core.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[ERPPurchaseRead]:
    rows, total = await list_purchases(session, tenant=tenant, limit=limit, offset=offset)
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
