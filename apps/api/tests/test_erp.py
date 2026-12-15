"""ERP Core tests: catalog, inventory, customers, vendors, sales, purchases, and isolation."""

from __future__ import annotations

from datetime import date

from httpx import AsyncClient
from tests.conftest import register_and_create_org


async def test_erp_inventory_sales_purchases_and_monetary_accuracy(
    client: AsyncClient,
) -> None:
    org = await register_and_create_org(
        client,
        email="ops@erptest.io",
        full_name="Ops Director",
        org_name="Precision Manufacturing",
        org_slug="precision-mfg",
    )
    org_id = org["organization"]["id"]  # type: ignore[index]
    headers = org["headers"]  # type: ignore[assignment]

    # Department
    dept = await client.post(
        f"/api/v1/organizations/{org_id}/erp/departments",
        json={"code": "OPS", "name": "Operations"},
        headers=headers,  # type: ignore[arg-type]
    )
    assert dept.status_code == 201
    dept_id = dept.json()["id"]

    # Service cannot track inventory
    bad_svc = await client.post(
        f"/api/v1/organizations/{org_id}/erp/products",
        json={
            "sku": "SVC-01",
            "name": "Advisory",
            "item_type": "service",
            "unit_price": "250.00",
            "track_inventory": True,
        },
        headers=headers,  # type: ignore[arg-type]
    )
    assert bad_svc.status_code == 422

    # Create tracked physical product with 10 units opening stock
    prod = await client.post(
        f"/api/v1/organizations/{org_id}/erp/products",
        json={
            "sku": "HW-100",
            "name": "Industrial Sensor",
            "item_type": "product",
            "category": "Hardware",
            "unit_price": "125.50",
            "track_inventory": True,
            "stock_quantity": "10.000",
        },
        headers=headers,  # type: ignore[arg-type]
    )
    assert prod.status_code == 201
    prod_id = prod.json()["id"]

    # Create Customer and Vendor
    cust = await client.post(
        f"/api/v1/organizations/{org_id}/erp/customers",
        json={
            "name": "Apex Robotics",
            "email": "procurement@apex.io",
            "company_name": "Apex Robotics Inc",
        },
        headers=headers,  # type: ignore[arg-type]
    )
    assert cust.status_code == 201
    cust_id = cust.json()["id"]

    vendor = await client.post(
        f"/api/v1/organizations/{org_id}/erp/vendors",
        json={
            "name": "Silicon Foundry",
            "category": "Components",
            "payment_terms": "Net 15",
        },
        headers=headers,  # type: ignore[arg-type]
    )
    assert vendor.status_code == 201
    vendor_id = vendor.json()["id"]

    # Purchase 5 units -> stock becomes 15.000
    pur = await client.post(
        f"/api/v1/organizations/{org_id}/erp/purchases",
        json={
            "vendor_id": vendor_id,
            "product_id": prod_id,
            "department_id": dept_id,
            "quantity": "5.000",
            "unit_cost": "60.25",
            "purchase_date": str(date.today()),
            "status": "received",
        },
        headers=headers,  # type: ignore[arg-type]
    )
    assert pur.status_code == 201
    assert pur.json()["total_amount"] == "301.25"

    # Sale 4 units -> stock becomes 11.000, server computes 4 * 125.50 = 502.00
    sale = await client.post(
        f"/api/v1/organizations/{org_id}/erp/sales",
        json={
            "customer_id": cust_id,
            "product_id": prod_id,
            "department_id": dept_id,
            "quantity": "4.000",
            "unit_price": "125.50",
            "sale_date": str(date.today()),
            "status": "confirmed",
        },
        headers=headers,  # type: ignore[arg-type]
    )
    assert sale.status_code == 201
    assert sale.json()["total_amount"] == "502.00"

    # Overselling 20 units (only 11 available) is rejected with 409
    oversell = await client.post(
        f"/api/v1/organizations/{org_id}/erp/sales",
        json={
            "customer_id": cust_id,
            "product_id": prod_id,
            "quantity": "20.000",
            "unit_price": "125.50",
            "sale_date": str(date.today()),
            "status": "confirmed",
        },
        headers=headers,  # type: ignore[arg-type]
    )
    assert oversell.status_code == 409

    # Movements audit trail reflects opening (10), purchase (+5), sale (-4)
    moves = (
        await client.get(
            f"/api/v1/organizations/{org_id}/erp/products/{prod_id}/movements",
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()
    assert len(moves) == 3

    summary = (
        await client.get(
            f"/api/v1/organizations/{org_id}/erp/summary",
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()
    assert summary["sales_total"] == "502.00"
    assert summary["purchases_total"] == "301.25"


async def test_erp_tenant_isolation(client: AsyncClient) -> None:
    org_a = await register_and_create_org(
        client,
        email="erpa@org.io",
        full_name="ERP A",
        org_name="ERP Org A",
        org_slug="erp-org-a",
    )
    org_b = await register_and_create_org(
        client,
        email="erpb@org.io",
        full_name="ERP B",
        org_name="ERP Org B",
        org_slug="erp-org-b",
    )
    org_a_id = org_a["organization"]["id"]  # type: ignore[index]
    b_headers = org_b["headers"]  # type: ignore[assignment]

    for path in ("summary", "products", "customers", "vendors", "sales", "purchases"):
        resp = await client.get(
            f"/api/v1/organizations/{org_a_id}/erp/{path}",
            headers=b_headers,  # type: ignore[arg-type]
        )
        assert resp.status_code == 403
