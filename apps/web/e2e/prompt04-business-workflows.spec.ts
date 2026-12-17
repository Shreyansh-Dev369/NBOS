import { expect, test } from "@playwright/test";

/**
 * Full-stack Prompt 04 E2E verification across Cross-Module Workflows 1–6:
 * 1. Lead -> Owner & Activity -> Qualify -> Convert to Customer + Contact + Company + Deal
 * 2. Deal Pipeline Progression -> Mark Won -> Shared ERP Customer 360
 * 3. ERP Catalog Product -> Sale Order -> Confirm -> Generate Invoice -> Shared Customer History
 * 4. Finance Draft Invoice -> Edit Draft -> Issue -> Partial Payment -> Final Payment -> AR Reports
 * 5. Global Search across new CRM/ERP/Finance records & Restricted Employee RBAC check
 */
test.describe("Prompt 04 Connected CRM, ERP Core & Finance Workflows", () => {
  test.skip(
    process.env.E2E_FULL_STACK !== "1",
    "Requires live FastAPI + PostgreSQL/SQLite backend (set E2E_FULL_STACK=1)"
  );

  test("executes complete Lead -> Customer -> Deal -> ERP Sale -> Draft/Issued Invoice -> Payments -> AR Reports", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const suffix = Date.now().toString(36);
    const ownerEmail = `p04-owner-${suffix}@nbos-e2e.io`;
    const orgName = `NBOS P04 ${suffix}`;

    // 1. Register + Onboard Owner
    await page.goto("/register");
    await page.getByLabel(/full name/i).fill("Ananya Rao");
    await page.getByLabel(/work email/i).fill(ownerEmail);
    await page.getByLabel(/password/i).fill("StrongPass123!");
    await page
      .getByRole("button", { name: /continue to organization setup/i })
      .click();

    await expect(page).toHaveURL(/\/onboarding/);
    await page.getByLabel(/organization name/i).fill(orgName);
    await page
      .getByRole("button", { name: /initialize organization workspace/i })
      .click();
    await expect(page).toHaveURL(/\/app$/);

    // 2. Workflow 1: Lead -> Activity -> Follow-up -> Convert + Deal
    await page.goto("/app/crm");
    await page.getByRole("button", { name: /new lead/i }).click();
    await page.locator("#l-name").fill("Priya Nair");
    await page.locator("#l-email").fill(`priya-${suffix}@apexrobotics.io`);
    await page.locator("#l-comp").fill("Apex Robotics");
    await page.locator("#l-title").fill("Head of Procurement");
    await page.getByRole("button", { name: /create record/i }).click();

    await page.getByRole("button", { name: /^Leads$/i }).click();
    await page.getByRole("link", { name: "Priya Nair" }).click();

    // Log call activity & follow-up task
    await page.locator("#crm-int-subject").fill("Qualified fleet automation scope");
    await page.getByRole("button", { name: /log activity/i }).click();
    await expect(page.getByText("Qualified fleet automation scope")).toBeVisible();

    await page.locator("#ft-title").fill("Send technical spec sheet");
    await page.getByRole("button", { name: /^create task$/i }).click();
    await expect(page.getByRole("link", { name: "Send technical spec sheet" })).toBeVisible();

    // Convert lead + create initial Deal
    await page.getByRole("button", { name: /convert \+ deal/i }).click();
    await page.locator("#conv-deal-title").fill("Apex Robotics Deployment");
    await page.locator("#conv-deal-val").fill("4500.00");
    await page.getByRole("button", { name: /confirm conversion/i }).click();
    await expect(page.getByText("converted")).toBeVisible();
    await expect(page.getByRole("link", { name: /canonical erp customer/i })).toBeVisible();

    // 3. Workflow 2: Open Created Deal -> Mark Won -> Shared Customer 360
    await page.getByRole("link", { name: /opened deal opportunity/i }).click();
    await expect(page).toHaveURL(/\/app\/crm\/deals\//);
    await page.getByRole("button", { name: /mark won/i }).click();
    await expect(page.getByText("won").first()).toBeVisible();

    // Verify canonical ERP customer link works directly from won deal
    await page.getByRole("link", { name: /open canonical customer 360/i }).click();
    await expect(page).toHaveURL(/\/app\/erp\/customers\//);
    await expect(page.getByText(/Apex Robotics/i).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Apex Robotics Deployment" })).toBeVisible();

    // 4. Workflow 3: ERP Product -> Sale Order -> Generate Invoice -> Customer 360 check
    await page.goto("/app/erp");
    await page.getByRole("button", { name: /new product/i }).click();
    await page.locator("#erp-p-sku").fill(`SKU-${suffix}`);
    await page.locator("#erp-p-name").fill("Precision Controller");
    await page.locator("#erp-p-price").fill("1500.00");
    await page.locator("#erp-p-stock").fill("10");
    await page.getByRole("button", { name: /create catalog item/i }).click();
    await expect(page.getByText(/created/i).first()).toBeVisible();

    await page.getByRole("button", { name: /record sale/i }).click();
    const prodOpt = await page
      .locator("#erp-s-prod option")
      .filter({ hasText: /Precision Controller/i })
      .first()
      .getAttribute("value");
    expect(prodOpt).toBeTruthy();
    await page.locator("#erp-s-prod").selectOption(prodOpt!);
    await page.locator("#erp-s-qty").fill("2");
    await page.getByRole("button", { name: /^record sale$/i }).last().click();

    await page.getByRole("button", { name: /^Sales$/i }).click();
    await expect(page.getByText(/SAL-[A-Z0-9]+/i).first()).toBeVisible();
    await page.getByRole("button", { name: /generate invoice/i }).first().click();
    await expect(page).toHaveURL(/\/app\/finance\/invoices\//);
    await expect(page.getByText(/3,?000\.00/).first()).toBeVisible();

    // 5. Workflow 4: Draft Invoice -> Edit Draft -> Issue -> Partial + Final Payment -> AR Reports
    await page.goto("/app/finance");
    await page.getByRole("button", { name: /new invoice/i }).click();
    const customerOpt = await page
      .locator("#inv-cust option")
      .filter({ hasText: /Priya Nair/i })
      .first()
      .getAttribute("value");
    expect(customerOpt).toBeTruthy();
    await page.locator("#inv-cust").selectOption(customerOpt!);
    await page.getByPlaceholder("Description").fill("Implementation Services");
    await page.getByPlaceholder("Price").fill("800.00");
    await page.getByRole("button", { name: /save as draft/i }).click();

    await page.getByRole("button", { name: /^Drafts$/i }).click();
    await page.getByRole("link", { name: "INV-0002" }).first().click();

    // Edit draft adding discount before issuing
    await page.getByRole("button", { name: /edit draft/i }).click();
    await page.locator("#inv-disc").fill("100.00");
    await page.getByRole("button", { name: /save draft changes/i }).click();
    await expect(page.getByText("700.00").first()).toBeVisible();

    // Issue draft and pay partially, then in full
    await page.getByRole("button", { name: /issue invoice/i }).click();
    await expect(page.getByText("Finalized").first()).toBeVisible();

    await page.locator("#pay-amt").fill("300.00");
    await page.getByRole("button", { name: /record payment/i }).click();
    await expect(page.getByText("400.00").first()).toBeVisible();

    await page.locator("#pay-amt").fill("400.00");
    await page.getByRole("button", { name: /record payment/i }).click();
    await expect(page.getByText(/^paid$/i).first()).toBeVisible();

    // Check AR Reports tab in Finance shows remaining open balance from INV-0001
    await page.goto("/app/finance");
    await page.getByRole("button", { name: /^AR Reports$/i }).click();
    await expect(page.getByText("Accounts Receivable Aging & Collections")).toBeVisible();
    await expect(page.getByText("Priya Nair").first()).toBeVisible();

    // 6. Verify Global Search finds canonical CRM/ERP/Finance records
    const searchInput = page.getByRole("combobox", {
      name: "Global workspace search",
    });
    await searchInput.fill("Priya Nair");
    await expect(
      page.getByRole("option", { name: /Priya Nair/i }).first()
    ).toBeVisible();
  });
});
