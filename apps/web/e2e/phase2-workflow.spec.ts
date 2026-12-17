import { expect, test } from "@playwright/test";

/**
 * Full-stack Phase 2 workflow test covering Section 12 end-to-end journey:
 * Register -> Org + Modules -> Invite + Role -> CRM Lead -> Convert to Customer
 * -> Deal -> Follow-up Task -> Invoice -> Payment -> Project -> Tasks -> Complete
 * -> Dashboard update -> Restricted Employee RBAC verification.
 *
 * Executed in CI `e2e-full-stack` (PostgreSQL + FastAPI + Next.js) when E2E_FULL_STACK=1.
 */
test.describe("Phase 2 Full-Stack End-to-End Business Flow", () => {
  test.skip(
    process.env.E2E_FULL_STACK !== "1",
    "Requires live FastAPI + PostgreSQL backend (set E2E_FULL_STACK=1)"
  );

  test("complete multi-module business operating system journey", async ({
    page,
    browser,
  }) => {
    const suffix = Date.now().toString(36);
    const ownerEmail = `owner-${suffix}@nbos-e2e.io`;
    const empEmail = `emp-${suffix}@nbos-e2e.io`;
    const orgName = `NBOS E2E ${suffix}`;

    // 1. Register Owner + create Organization with all 5 modules enabled
    await page.goto("/register");
    await page.getByLabel(/full name/i).fill("E2E Owner");
    await page.getByLabel(/work email/i).fill(ownerEmail);
    await page.getByLabel(/password/i).fill("StrongPass123!");
    await page.getByRole("button", { name: /continue to organization setup/i }).click();

    await expect(page).toHaveURL(/\/onboarding/);
    await page.getByLabel(/organization name/i).fill(orgName);
    await page
      .getByRole("button", { name: /initialize organization workspace/i })
      .click();
    await expect(page).toHaveURL(/\/app$/);

    // 2. Invite an employee (Employee role omits finance.read)
    await page.goto("/app/team");
    await page.getByLabel(/email address/i).fill(empEmail);
    await page.getByRole("button", { name: /send invite/i }).click();
    const inviteTokenText = await page
      .getByRole("main")
      .locator(".nbos-mono")
      .filter({ hasText: /^.{16,}$/ })
      .first()
      .textContent();
    const inviteToken = (inviteTokenText ?? "").trim();
    expect(inviteToken.length).toBeGreaterThan(10);

    // 3. Create CRM Lead -> Convert into canonical ERP Customer -> Schedule Follow-up Task
    await page.goto("/app/crm");
    await page.getByRole("button", { name: /new lead/i }).click();
    await page.locator("#l-name").fill("Elena Vance");
    await page.locator("#l-email").fill(`elena-${suffix}@client.io`);
    await page.locator("#l-comp").fill("Vance Manufacturing");
    await page.getByRole("button", { name: /create record/i }).click();

    await page.getByRole("button", { name: /^Leads$/i }).click();
    await page.getByRole("link", { name: "Elena Vance" }).click();
    await page.getByRole("button", { name: /convert to customer/i }).click();
    await expect(page.getByText("converted")).toBeVisible();

    await page.locator("#ft-title").fill("Prepare CRM onboarding quote");
    await page.getByRole("button", { name: /create task/i }).click();
    await expect(
      page.getByRole("link", { name: "Prepare CRM onboarding quote" })
    ).toBeVisible();

    // Create CRM Deal linked to Vance Manufacturing
    await page.goto("/app/crm");
    await page.getByRole("button", { name: /new deal/i }).click();
    await page.locator("#d-title").fill("Vance Annual Contract");
    await page.locator("#d-val").fill("1200.00");
    await page.getByRole("button", { name: /create record/i }).click();
    await expect(page.getByText("Vance Annual Contract")).toBeVisible();

    // 4. Create Finance Invoice for converted ERP customer & record partial payment
    await page.goto("/app/finance");
    await page.getByRole("button", { name: /new invoice/i }).click();
    const customerOption = await page
      .locator("#inv-cust option")
      .filter({ hasText: /Elena Vance|Vance/i })
      .first()
      .getAttribute("value");
    expect(customerOption).toBeTruthy();
    await page.locator("#inv-cust").selectOption(customerOption!);
    await page.getByPlaceholder("Description").fill("Platform Annual Subscription");
    await page.getByPlaceholder("Price").fill("1200.00");
    await page.getByRole("button", { name: /issue invoice/i }).click();

    await page.getByRole("link", { name: "INV-0001" }).first().click();
    await page.locator("#pay-amt").fill("500.00");
    await page.getByRole("button", { name: /record payment/i }).click();
    await expect(page.getByText(/700\.00/).first()).toBeVisible();

    // 5. Create Project -> Add Project Task -> Complete Project Task -> Verify 100% progress
    await page.goto("/app/projects");
    await page.getByRole("button", { name: /new project/i }).click();
    await page.getByLabel(/project name/i).fill("Vance Rollout");
    await page.getByRole("button", { name: /^create project$/i }).click();

    await page.getByRole("link", { name: "Vance Rollout" }).click();
    await page.getByRole("button", { name: /add task/i }).click();
    await page.getByLabel(/task title/i).fill("Configure customer SSO");
    await page.getByRole("button", { name: /^create task$/i }).click();
    await expect(
      page.getByRole("link", { name: "Configure customer SSO" })
    ).toBeVisible();

    await page.getByRole("button", { name: /^Complete$/i }).click();
    await expect(page.getByText("100%").first()).toBeVisible();

    // 6. Verify Owner Dashboard reflects actual cross-module figures
    await page.goto("/app");
    await expect(page.getByText("Finance Summary")).toBeVisible();
    await expect(page.getByText(/500\.00/).first()).toBeVisible();
    await expect(page.getByText(/700\.00/).first()).toBeVisible();
    await expect(page.getByText("Projects Delivery")).toBeVisible();

    // 7. Restricted Employee accepts invite and verifies finance summary is forbidden/hidden
    const empCtx = await browser.newContext();
    const empPage = await empCtx.newPage();
    await empPage.goto("/register");
    await empPage.getByLabel(/full name/i).fill("Restricted Employee");
    await empPage.getByLabel(/work email/i).fill(empEmail);
    await empPage.getByLabel(/password/i).fill("StrongPass123!");
    await empPage.getByRole("button", { name: /continue to organization setup/i }).click();

    await expect(empPage).toHaveURL(/\/onboarding/);
    await empPage.getByPlaceholder("Paste invitation token").fill(inviteToken);
    await empPage.getByRole("button", { name: /join workspace/i }).click();
    await expect(empPage).toHaveURL(/\/app$/);

    await expect(empPage.getByText("CRM Pipeline")).toBeVisible();
    await expect(empPage.getByText("Finance Summary")).not.toBeVisible();
    await empCtx.close();
  });
});
