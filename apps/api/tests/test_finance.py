"""Finance tests: Decimal precision, invoices, partial payments, overpayments, and exports."""

from __future__ import annotations

from datetime import date, timedelta

from httpx import AsyncClient
from tests.conftest import register_and_create_org


async def test_finance_invoices_payments_precision_and_exports(
    client: AsyncClient,
) -> None:
    org = await register_and_create_org(
        client,
        email="cfo@finorg.io",
        full_name="Finance Owner",
        org_name="Fin Corp",
        org_slug="fin-corp",
        enabled_modules=["tasks", "erp_core", "finance"],
    )
    org_id = org["organization"]["id"]  # type: ignore[index]
    headers = org["headers"]  # type: ignore[assignment]

    # Create canonical ERP customer and vendor
    cust = (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/customers",
            json={"name": "Nova Retail", "email": "ap@novaretail.io"},
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()
    vend = (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/vendors",
            json={"name": "Cloud Hosting Ltd"},
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()

    # Fetch default categories
    cats = (
        await client.get(
            f"/api/v1/organizations/{org_id}/finance/categories",
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()
    exp_cat = next(c for c in cats if c["kind"] == "expense")

    # Record an expense
    exp = await client.post(
        f"/api/v1/organizations/{org_id}/finance/transactions",
        json={
            "kind": "expense",
            "category_id": exp_cat["id"],
            "amount": "450.75",
            "transaction_date": str(date.today()),
            "description": "Cloud compute hosting",
            "vendor_id": vend["id"],
        },
        headers=headers,  # type: ignore[arg-type]
    )
    assert exp.status_code == 201

    # Create invoice: 3 x 33.33 = 99.99, 10% tax = 10.00 -> gross 109.99, discount 9.99 -> 100.00
    inv_resp = await client.post(
        f"/api/v1/organizations/{org_id}/finance/invoices",
        json={
            "customer_id": cust["id"],
            "issue_date": str(date.today() - timedelta(days=10)),
            "due_date": str(date.today() - timedelta(days=1)),
            "discount_amount": "9.99",
            "items": [
                {
                    "description": "Consulting retainer",
                    "quantity": "3.000",
                    "unit_price": "33.33",
                    "tax_rate_percent": "10.00",
                }
            ],
        },
        headers=headers,  # type: ignore[arg-type]
    )
    assert inv_resp.status_code == 201
    inv = inv_resp.json()
    assert inv["invoice_number"] == "INV-0001"
    assert inv["subtotal_amount"] == "99.99"
    assert inv["tax_amount"] == "10.00"
    assert inv["total_amount"] == "100.00"
    assert inv["balance_due"] == "100.00"
    assert inv["is_overdue"] is True

    # Overpayment (> 100.00) must be rejected with 409
    overpay = await client.post(
        f"/api/v1/organizations/{org_id}/finance/invoices/{inv['id']}/payments",
        json={"amount": "120.00", "payment_date": str(date.today())},
        headers=headers,  # type: ignore[arg-type]
    )
    assert overpay.status_code == 409

    # Partial payment 40.00 -> balance 60.00, status partially_paid
    part_pay = await client.post(
        f"/api/v1/organizations/{org_id}/finance/invoices/{inv['id']}/payments",
        json={
            "amount": "40.00",
            "payment_date": str(date.today()),
            "method": "bank_transfer",
            "reference": "WIRE-01",
        },
        headers=headers,  # type: ignore[arg-type]
    )
    assert part_pay.status_code == 201
    assert part_pay.json()["status"] == "partially_paid"
    assert part_pay.json()["amount_paid"] == "40.00"
    assert part_pay.json()["balance_due"] == "60.00"

    # Cannot void invoice with recorded payment
    void_fail = await client.post(
        f"/api/v1/organizations/{org_id}/finance/invoices/{inv['id']}/void",
        headers=headers,  # type: ignore[arg-type]
    )
    assert void_fail.status_code == 409

    # Verify summary metrics accurately distinguish invoiced vs cash_received vs outstanding
    summary = (
        await client.get(
            f"/api/v1/organizations/{org_id}/finance/summary",
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()
    assert summary["total_invoiced"] == "100.00"
    assert summary["cash_received"] == "40.00"
    assert summary["outstanding_balance"] == "60.00"
    assert summary["total_income"] == "40.00"
    assert summary["total_expenses"] == "450.75"
    assert summary["net_operating_difference"] == "-410.75"
    assert summary["overdue_invoices_count"] == 1

    # Export CSV & Download valid PDF
    csv_resp = await client.get(
        f"/api/v1/organizations/{org_id}/finance/export/transactions.csv",
        headers=headers,  # type: ignore[arg-type]
    )
    assert csv_resp.status_code == 200
    assert "Cloud compute hosting" in csv_resp.text

    pdf_resp = await client.get(
        f"/api/v1/organizations/{org_id}/finance/invoices/{inv['id']}/pdf",
        headers=headers,  # type: ignore[arg-type]
    )
    assert pdf_resp.status_code == 200
    assert pdf_resp.content.startswith(b"%PDF-1.4")
    assert b"INV-0001" in pdf_resp.content


async def test_finance_tenant_isolation_and_module_gate(client: AsyncClient) -> None:
    org_a = await register_and_create_org(
        client,
        email="fina@org.io",
        full_name="Fin A",
        org_name="Fin Org A",
        org_slug="fin-org-a",
        enabled_modules=["tasks", "erp_core", "finance"],
    )
    org_b = await register_and_create_org(
        client,
        email="finb@org.io",
        full_name="Fin B",
        org_name="Fin Org B",
        org_slug="fin-org-b",
        enabled_modules=["tasks", "erp_core"],  # finance disabled in Org B
    )
    org_a_id = org_a["organization"]["id"]  # type: ignore[index]
    org_b_id = org_b["organization"]["id"]  # type: ignore[index]
    b_headers = org_b["headers"]  # type: ignore[assignment]

    # Disabled finance module in Org B returns 403 module_disabled
    disabled_resp = await client.get(
        f"/api/v1/organizations/{org_b_id}/finance/summary",
        headers=b_headers,  # type: ignore[arg-type]
    )
    assert disabled_resp.status_code == 403
    assert disabled_resp.json()["error"]["code"] == "module_disabled"

    # Cross-tenant Org B user cannot query Org A finance
    for path in ("summary", "categories", "transactions", "invoices"):
        resp = await client.get(
            f"/api/v1/organizations/{org_a_id}/finance/{path}",
            headers=b_headers,  # type: ignore[arg-type]
        )
        assert resp.status_code == 403
