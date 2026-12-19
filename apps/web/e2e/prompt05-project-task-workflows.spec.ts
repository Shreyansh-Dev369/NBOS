import { expect, test } from "@playwright/test";

/**
 * Prompt 05 Full-Stack E2E Workflows:
 * CRM Won Deal -> Delivery Project -> Members -> Milestones -> Project Tasks ->
 * Progress Derivation -> Dashboard -> Notifications -> Global Search Navigation ->
 * Access Restrictions (confidential project + non-finance user)
 */
test.describe("Prompt 05 Project & Task Management Full-Stack E2E", () => {
  test.skip(
    process.env.E2E_FULL_STACK !== "1",
    "Requires live FastAPI + Next.js full-stack backend (set E2E_FULL_STACK=1)"
  );

  test("completes all 11 end-to-end operational project, task, integration & RBAC scenarios", async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    const suffix = Date.now();
    const ownerEmail = `p5-owner-${suffix}@horizon-ops.io`;
    const empEmail = `p5-emp-${suffix}@horizon-ops.io`;
    const outsiderEmail = `p5-outsider-${suffix}@horizon-ops.io`;
    const orgName = `Horizon Ops ${suffix}`;

    // 1. Register Owner + Initialize Organization
    await page.goto("/register");
    await page.getByLabel(/full name/i).fill("P5 Delivery Director");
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

    // 2. Invite two Employee members: one project contributor and one non-member outsider
    await page.goto("/app/team");
    const roleSelect = page.locator("#invite-role");
    await expect(roleSelect).toBeVisible();
    const empRoleOpt = await roleSelect
      .locator("option", { hasText: /Employee/i })
      .first()
      .getAttribute("value");
    if (empRoleOpt) {
      await roleSelect.selectOption(empRoleOpt);
    }

    await page.getByLabel(/email address/i).fill(empEmail);
    await page.getByRole("button", { name: /send invite/i }).click();
    const tokenBanner = page
      .getByText(/Invitation token generated/i)
      .locator("..")
      .locator("p.nbos-mono");
    await expect(tokenBanner).toBeVisible();
    const inviteToken1 = (await tokenBanner.innerText()).trim();
    expect(inviteToken1.length).toBeGreaterThan(10);

    await page.getByLabel(/email address/i).fill(outsiderEmail);
    await page.getByRole("button", { name: /send invite/i }).click();
    await expect(tokenBanner).not.toHaveText(inviteToken1);
    const inviteToken2 = (await tokenBanner.innerText()).trim();
    expect(inviteToken2.length).toBeGreaterThan(10);

    // Accept invites sequentially in isolated contexts (saves storage state so peak Chrome memory stays minimal)
    const empCtx1 = await browser.newContext();
    const empInitPage = await empCtx1.newPage();
    await empInitPage.goto("/register");
    await empInitPage.getByLabel(/full name/i).fill("Delivery Engineer");
    await empInitPage.getByLabel(/work email/i).fill(empEmail);
    await empInitPage.getByLabel(/password/i).fill("StrongPass123!");
    await empInitPage
      .getByRole("button", { name: /continue to organization setup/i })
      .click();
    await expect(empInitPage).toHaveURL(/\/onboarding/);
    await empInitPage.getByPlaceholder("Paste invitation token").fill(inviteToken1);
    await empInitPage.getByRole("button", { name: /join workspace/i }).click();
    await expect(empInitPage).toHaveURL(/\/app$/);
    const empState = await empCtx1.storageState();
    await empCtx1.close();

    const outCtx1 = await browser.newContext();
    const outInitPage = await outCtx1.newPage();
    await outInitPage.goto("/register");
    await outInitPage.getByLabel(/full name/i).fill("Non-Member Employee");
    await outInitPage.getByLabel(/work email/i).fill(outsiderEmail);
    await outInitPage.getByLabel(/password/i).fill("StrongPass123!");
    await outInitPage
      .getByRole("button", { name: /continue to organization setup/i })
      .click();
    await expect(outInitPage).toHaveURL(/\/onboarding/);
    await outInitPage.getByPlaceholder("Paste invitation token").fill(inviteToken2);
    await outInitPage.getByRole("button", { name: /join workspace/i }).click();
    await expect(outInitPage).toHaveURL(/\/app$/);
    const outState = await outCtx1.storageState();
    await outCtx1.close();

    // 3. CRM Lead -> Convert -> Deal -> Mark Won -> Launch Delivery Project
    await page.goto("/app/crm");
    await page.getByRole("button", { name: /new lead/i }).click();
    await page.locator("#l-name").fill("Elena Horizon");
    await page.locator("#l-email").fill(`elena-${suffix}@horizon.io`);
    await page.locator("#l-comp").fill("Horizon Robotics");
    await page.getByRole("button", { name: /create record/i }).click();

    await page.getByRole("button", { name: /^Leads$/i }).click();
    await page.getByRole("link", { name: "Elena Horizon" }).click();
    await page.getByRole("button", { name: /convert to customer/i }).click();
    await expect(page.getByText("converted")).toBeVisible();

    await page.goto("/app/crm");
    await page.getByRole("button", { name: /new deal/i }).click();
    await page.locator("#d-title").fill("Horizon Factory Automation");
    await page.locator("#d-val").fill("24000.00");
    await page.getByRole("button", { name: /create record/i }).click();

    await page
      .getByRole("link", { name: "Horizon Factory Automation" })
      .first()
      .click();
    await page.getByRole("button", { name: /mark won/i }).click();
    const launchBtn = page.getByRole("button", {
      name: /launch delivery project/i,
    });
    await expect(launchBtn).toBeVisible();
    await launchBtn.click();
    await expect(page).toHaveURL(/\/app\/projects\//);

    const projectUrl = page.url();

    // 4. Add Organization Member to Project (Contributor)
    await page.getByRole("tab", { name: /members/i }).click();
    await page.getByRole("button", { name: /add member/i }).click();
    const memberSelect = page.getByLabel(/organization member/i);
    const engOption = await memberSelect
      .locator("option", { hasText: /Delivery Engineer/i })
      .first()
      .getAttribute("value");
    expect(engOption).toBeTruthy();
    await memberSelect.selectOption(engOption!);
    await page.getByLabel(/project role/i).selectOption("contributor");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /^add member$/i })
      .click();
    await expect(page.getByText("Delivery Engineer")).toBeVisible();

    // 5. Create Milestone ("Horizon Go-Live Gate")
    await page.getByRole("button", { name: /new milestone/i }).click();
    await page.getByLabel(/milestone title/i).fill("Horizon Go-Live Gate");
    await page.getByLabel(/target due date/i).fill("2026-12-28");
    await page.getByRole("button", { name: /^create milestone$/i }).click();
    await page.getByRole("tab", { name: /milestones/i }).click();
    await expect(page.getByText("Horizon Go-Live Gate")).toBeVisible();

    // 6. Create 2 Project Tasks (one assigned to Delivery Engineer, linked to Milestone)
    await page.getByRole("button", { name: /add task/i }).click();
    await page.getByLabel(/task title/i).fill("Configure Edge Sensors");
    const taskAssigneeSelect = page.getByLabel(/^Assignee$/i);
    const assigneeOpt = await taskAssigneeSelect
      .locator("option", { hasText: /Delivery Engineer/i })
      .first()
      .getAttribute("value");
    expect(assigneeOpt).toBeTruthy();
    await taskAssigneeSelect.selectOption(assigneeOpt!);
    await page
      .getByLabel(/^Milestone$/i)
      .selectOption({ label: "Horizon Go-Live Gate" });
    await page.getByRole("button", { name: /^create task$/i }).click();

    await page.getByRole("button", { name: /add task/i }).click();
    await page.getByLabel(/task title/i).fill("Validate Telemetry Pipeline");
    await page.getByRole("button", { name: /^create task$/i }).click();

    await page.getByRole("tab", { name: /overview/i }).click();
    await expect(
      page.getByRole("link", { name: "Configure Edge Sensors" })
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Validate Telemetry Pipeline" })
    ).toBeVisible();

    // 7. Engineer sees Assignment Notification & completes assigned task -> Progress 50%
    const empCtx = await browser.newContext({ storageState: empState });
    const empPage = await empCtx.newPage();
    await empPage.goto("/app/my-work");
    await expect(
      empPage.getByRole("link", { name: "Configure Edge Sensors" })
    ).toBeVisible();
    await empPage
      .getByRole("button", { name: /mark configure edge sensors complete/i })
      .click();
    await expect(
      empPage.getByRole("tab", { name: /completed/i })
    ).toContainText("1");

    await empPage.getByRole("tab", { name: /notifications/i }).click();
    await expect(
      empPage.getByText(/Configure Edge Sensors/i).first()
    ).toBeVisible();
    await empCtx.close();

    // 8. Owner refreshes project -> verifies derived progress is 50%, completes milestone
    await page.reload();
    await expect(page.getByText("50%").first()).toBeVisible();
    await page.getByRole("tab", { name: /milestones/i }).click();
    await page.getByRole("button", { name: /^Complete$/i }).first().click();
    await expect(
      page
        .locator("li", { hasText: "Horizon Go-Live Gate" })
        .getByText("completed", { exact: true })
    ).toBeVisible();

    // 9. Owner opens /app Dashboard -> verifies Projects & Tasks delivery summaries
    await page.goto("/app");
    await expect(page.getByText("Projects & Milestones")).toBeVisible();
    await expect(page.getByText("Tasks Overview")).toBeVisible();
    await expect(page.getByText("50%").first()).toBeVisible();

    // 10. Global Search finds Project and navigates cleanly
    const searchInput = page.getByRole("combobox", {
      name: "Global workspace search",
    });
    await searchInput.fill("Horizon");
    const searchOption = page
      .getByRole("option", { name: /Horizon Factory Automation/i })
      .first();
    await expect(searchOption).toBeVisible({ timeout: 10_000 });
    await searchOption.click();
    await expect(page).toHaveURL(/\/app\/projects\//);

    // 11. Access Restrictions: Non-member employee cannot see project or open its workspace
    const outCtx = await browser.newContext({ storageState: outState });
    const outPage = await outCtx.newPage();
    await outPage.goto("/app/projects");
    await expect(
      outPage.getByRole("link", { name: /Horizon Factory Automation/i })
    ).not.toBeVisible();
    await outPage.goto(projectUrl);
    await expect(outPage.getByText(/Project unavailable/i)).toBeVisible();

    await outCtx.close();
  });
});
