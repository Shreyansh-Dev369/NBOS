import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const SCREENSHOT_DIR = path.resolve(
  __dirname,
  "../../../docs/qa/prompt-07/screenshots"
);

function shotPath(filename: string): string {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  return path.join(SCREENSHOT_DIR, filename);
}

async function assertNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    scrollWidth,
    `${label}: horizontal overflow (${scrollWidth}px > ${clientWidth}px)`
  ).toBeLessThanOrEqual(clientWidth + 2);
}

async function setThemeViaStorageAndReload(
  page: Page,
  theme: "light" | "dark"
): Promise<void> {
  await page.evaluate((t) => {
    window.localStorage.setItem("nbos-theme", t);
    document.documentElement.setAttribute("data-theme", t);
  }, theme);
  await page.reload({ waitUntil: "networkidle" });
}

test.describe("Prompt 07 V1 Full Release Validation & Visual QA", () => {
  test.skip(
    process.env.E2E_FULL_STACK !== "1",
    "Requires live FastAPI + Next.js full-stack servers (set E2E_FULL_STACK=1)"
  );

  test("executes complete V1 user journeys, RBAC, isolation, and Desktop/Tablet/Mobile Light/Dark QA", async ({
    page,
    browser,
  }) => {
    test.setTimeout(240_000);

    const runtimeErrors: string[] = [];
    page.on("pageerror", (err) => runtimeErrors.push(`pageerror: ${err.message}`));

    const uniq = `${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
    const ownerEmail = `p7-owner-${uniq}@nbos-v1.io`;
    const memberEmail = `p7-member-${uniq}@nbos-v1.io`;
    const tenantBEmail = `p7-tenantb-${uniq}@nbos-v1.io`;
    const orgName = `P7 Release Holdings ${uniq}`;
    const orgSlug = `p7-rel-${uniq}`;

    // 1. Marketing Homepage (Light Desktop -> Dark Desktop -> Mobile)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.getByText(/37 server-enforced RBAC permissions/i)).toBeVisible();
    await assertNoHorizontalOverflow(page, "Marketing Light Desktop");
    await page.screenshot({
      path: shotPath("01-marketing-home-light.png"),
      fullPage: false,
    });

    await setThemeViaStorageAndReload(page, "dark");
    await assertNoHorizontalOverflow(page, "Marketing Dark Desktop");
    await page.screenshot({
      path: shotPath("02-marketing-home-dark.png"),
      fullPage: false,
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    await assertNoHorizontalOverflow(page, "Marketing Dark Mobile");
    await page.screenshot({
      path: shotPath("03-marketing-home-mobile.png"),
      fullPage: false,
    });

    // Reset to light desktop for interactive flow
    await page.setViewportSize({ width: 1440, height: 900 });
    await setThemeViaStorageAndReload(page, "light");

    // 2. Register Owner + Initialize Organization Workspace
    await page.goto("/register");
    await page.getByLabel(/full name/i).fill("P7 Release Owner");
    await page.getByLabel(/work email/i).fill(ownerEmail);
    await page.getByLabel(/password/i).fill("StrongPass123!");
    await page.getByRole("button", { name: /continue to organization setup/i }).click();

    await expect(page).toHaveURL(/\/onboarding/);
    await page.getByLabel(/organization name/i).fill(orgName);
    await page
      .getByRole("button", { name: /initialize organization workspace/i })
      .click();
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByText(orgName).first()).toBeVisible();

    // 3. Sign out -> invalid password fails -> sign back in cleanly
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("button", { name: /sign out/i }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.getByLabel(/work email/i).fill(ownerEmail);
    await page.getByLabel(/password/i).fill("WrongPassword123!");
    await page.getByRole("button", { name: /sign in to workspace/i }).click();
    await expect(page.getByText(/sign in failed|invalid/i).first()).toBeVisible();

    await page.getByLabel(/password/i).fill("StrongPass123!");
    await page.getByRole("button", { name: /sign in to workspace/i }).click();
    await expect(page).toHaveURL(/\/app$/);

    // 4. Team & Custom Role Setup: create restricted role + invite member
    await page.goto("/app/roles", { waitUntil: "networkidle" });
    await page.locator("#role-name").fill("Task Operator");
    await page.locator("#role-slug").fill(`task-op-${uniq}`);
    await page.getByRole("checkbox", { name: /tasks\.read/i }).check();
    await page.getByRole("checkbox", { name: /tasks\.write/i }).check();
    await page.getByRole("checkbox", { name: /projects\.read/i }).check();
    await page.getByRole("checkbox", { name: /crm\.read/i }).check();
    await page.getByRole("button", { name: /create custom role/i }).click();
    await expect(page.getByText("Task Operator").first()).toBeVisible();

    await page.goto("/app/team", { waitUntil: "networkidle" });
    await page.locator("#invite-email").fill(memberEmail);
    await page
      .locator("#invite-role")
      .selectOption({ label: "Task Operator" });
    await page.getByRole("button", { name: /send invite/i }).click();
    await expect(page.getByText(/Invitation token generated/i)).toBeVisible();
    const tokenText = await page
      .locator("p.nbos-mono.break-all")
      .first()
      .innerText();
    const inviteToken = tokenText.trim();

    // Verify Settings screen + modules panel
    await page.goto("/app/settings?tab=modules", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    await page.screenshot({
      path: shotPath("15-settings-and-team.png"),
      fullPage: true,
    });

    // 5. CRM: Create Lead -> Convert + Deal -> Mark Won -> Launch Project
    await page.goto("/app/crm", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /new lead/i }).click();
    await page.locator("#l-name").fill("Jordan Meridian");
    await page.locator("#l-email").fill(`jordan-${uniq}@meridian.io`);
    await page.locator("#l-comp").fill("Meridian Aerospace");
    await page.getByRole("button", { name: /create record/i }).click();
    await expect(page.getByText("Jordan Meridian").first()).toBeVisible();
    await page.screenshot({
      path: shotPath("08-crm-workspace.png"),
      fullPage: true,
    });

    await page.getByRole("link", { name: "Jordan Meridian" }).first().click();
    await expect(page).toHaveURL(/\/app\/crm\/leads\//);
    await page.getByRole("button", { name: /convert \+ deal/i }).click();
    await page.getByRole("button", { name: /confirm conversion/i }).click();
    await expect(page.getByText(/Converted/i).first()).toBeVisible();

    const dealLink = page.locator("a[href*='/app/crm/deals/']").first();
    await dealLink.click();
    await expect(page).toHaveURL(/\/app\/crm\/deals\//);

    const wonStageBtn = page.getByRole("button", { name: /mark won/i }).first();
    await wonStageBtn.click();
    await expect(
      page.getByRole("button", { name: /launch delivery project/i })
    ).toBeVisible();
    await page.getByRole("button", { name: /launch delivery project/i }).click();
    await expect(page).toHaveURL(/\/app\/projects\//);

    const projectUrl = page.url();
    await expect(
      page.getByRole("heading", { name: /Meridian/i }).first()
    ).toBeVisible();
    await page.screenshot({
      path: shotPath("10-project-workspace.png"),
      fullPage: true,
    });

    // Capture Projects index too on navigation check
    await page.goto("/app/projects", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("link", { name: /Meridian/i }).first()
    ).toBeVisible();

    // 6. Tasks: Create task, edit/unassign test, switch to Kanban
    await page.goto("/app/tasks", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /new task/i }).click();
    await page.locator("#tk-title").fill("Finalize Aerospace Onboarding");
    await page.locator("#tk-prio").selectOption("high");
    await page.getByRole("button", { name: /create task/i }).click();
    await expect(
      page.getByText("Finalize Aerospace Onboarding").first()
    ).toBeVisible();

    await page.getByRole("button", { name: /kanban view/i }).click();
    await expect(
      page
        .getByRole("combobox", { name: /move finalize aerospace onboarding/i })
        .first()
    ).toBeVisible();
    await page.screenshot({
      path: shotPath("11-task-board.png"),
      fullPage: true,
    });

    // 7. Finance: Deep link from Dashboard "New invoice" -> Issue -> Record Payment
    await page.goto("/app", { waitUntil: "networkidle" });
    await page.getByRole("link", { name: /new invoice/i }).click();
    await expect(page).toHaveURL(/\/app\/finance\?create=invoice/);
    await expect(page.locator("#inv-cust")).toBeVisible();
    await expect
      .poll(() => page.locator("#inv-cust option").count())
      .toBeGreaterThan(1);
    await page.locator("#inv-cust").selectOption({ index: 1 });
    await page.getByPlaceholder("Description").first().fill("Aerospace Setup");
    await page.getByPlaceholder("Price").first().fill("1250.00");
    await page.getByRole("button", { name: /issue invoice/i }).click();
    await expect(page.getByText("INV-0001").first()).toBeVisible();

    await page.getByRole("link", { name: "INV-0001" }).first().click();
    await expect(page).toHaveURL(/\/app\/finance\/invoices\//);
    await page.locator("#pay-amt").fill("500.00");
    await page.getByRole("button", { name: /record payment/i }).click();
    await expect(page.getByText(/750\.00/).first()).toBeVisible();

    await page.goto("/app/finance", { waitUntil: "networkidle" });
    await page.screenshot({
      path: shotPath("09-finance-workspace.png"),
      fullPage: true,
    });

    // 8. Dashboard & Global Search + Light/Dark/Tablet/Mobile Visual QA
    await page.goto("/app", { waitUntil: "networkidle" });
    await expect(page.getByText(/750/).first()).toBeVisible();
    await assertNoHorizontalOverflow(page, "Dashboard Light Desktop");
    await page.screenshot({
      path: shotPath("04-dashboard-light.png"),
      fullPage: true,
    });

    // Global Search input
    const searchInput = page.getByRole("combobox", {
      name: /global workspace search/i,
    });
    await searchInput.fill("INV-0001");
    await expect(page.getByRole("option", { name: /INV-0001/i }).first()).toBeVisible();

    await setThemeViaStorageAndReload(page, "dark");
    await assertNoHorizontalOverflow(page, "Dashboard Dark Desktop");
    await page.screenshot({
      path: shotPath("05-dashboard-dark.png"),
      fullPage: true,
    });

    await page.setViewportSize({ width: 820, height: 1024 });
    await page.waitForTimeout(200);
    await assertNoHorizontalOverflow(page, "Dashboard Dark Tablet");
    await page.screenshot({
      path: shotPath("06-dashboard-tablet.png"),
      fullPage: false,
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    await assertNoHorizontalOverflow(page, "Dashboard Dark Mobile");
    await page.screenshot({
      path: shotPath("07-dashboard-mobile.png"),
      fullPage: false,
    });

    // Restore light desktop for AI module QA
    await page.setViewportSize({ width: 1440, height: 900 });
    await setThemeViaStorageAndReload(page, "light");

    // 9. AI Assistant, Knowledge Base & Approvals
    await page.goto("/app/ai", { waitUntil: "networkidle" });
    await expect(page.getByText(/AI Business Assistant/i).first()).toBeVisible();
    await page.screenshot({
      path: shotPath("12-ai-assistant.png"),
      fullPage: true,
    });

    await page.goto("/app/ai/knowledge", { waitUntil: "networkidle" });
    await page.locator("#kb-paste-title").fill("P7 SLA Guide");
    await page
      .locator("#kb-paste-body")
      .fill("Priority production SLA target response time is two hours.");
    await page.getByRole("button", { name: /index pasted text/i }).click();
    await expect(page.getByText("P7 SLA Guide").first()).toBeVisible();
    await expect(page.getByText(/chunked_unembedded/i).first()).toBeVisible();
    await page.locator("#rag-q").fill("SLA response");
    await page.getByRole("button", { name: /test pgvector retrieval/i }).click();
    await expect(
      page.getByText(/embedding provider is unconfigured/i).first()
    ).toBeVisible();
    await page.screenshot({
      path: shotPath("13-ai-knowledge.png"),
      fullPage: true,
    });

    // Verify Specialist Agents registry & honest unconfigured guard
    await page.goto("/app/ai/agents", { waitUntil: "networkidle" });
    await expect(page.locator("#agent-goal")).toBeVisible();
    await expect(page.getByText("create_project").first()).toBeVisible();

    // Propose & approve an AI write action via authenticated browser API call -> approve in UI
    const apiBase =
      process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000";
    const resolvedOrgId = await page.evaluate(async (baseUrl) => {
      const m = window.localStorage.getItem("nbos-active-org-id");
      if (m) return m;
      const res = await fetch(`${baseUrl}/api/v1/auth/me`, {
        credentials: "include",
      });
      const me = await res.json();
      return (me.active_organization_id as string) || "";
    }, apiBase);
    await page.evaluate(
      async ({ oid, baseUrl }) => {
        const csrf =
          document.cookie
            .split("; ")
            .find((c) => c.startsWith("nbos_csrf_token="))
            ?.split("=")[1] ?? "";
        await fetch(`${baseUrl}/api/v1/organizations/${oid}/ai/actions`, {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-NBOS-CSRF": decodeURIComponent(csrf),
          },
          body: JSON.stringify({
            action_type: "create_task",
            arguments: { title: "Approve Aerospace Audit", priority: "high" },
            preview_summary: "Create task: Approve Aerospace Audit",
          }),
        });
      },
      { oid: resolvedOrgId, baseUrl: apiBase }
    );

    await page.goto("/app/ai/actions", { waitUntil: "networkidle" });
    await expect(
      page.getByText("Create task: Approve Aerospace Audit").first()
    ).toBeVisible();
    await page.screenshot({
      path: shotPath("14-agent-approvals.png"),
      fullPage: true,
    });
    await page.getByRole("button", { name: /approve & execute/i }).first().click();
    await expect(page.getByText(/approved_executed/i).first()).toBeVisible();

    // 10. Restricted Invited User RBAC Enforcement
    const memCtx = await browser.newContext();
    const memPage = await memCtx.newPage();
    await memPage.setViewportSize({ width: 1440, height: 900 });
    await memPage.goto("/register");
    await memPage.getByLabel(/full name/i).fill("Task Operator User");
    await memPage.getByLabel(/work email/i).fill(memberEmail);
    await memPage.getByLabel(/password/i).fill("StrongPass123!");
    await memPage.getByRole("button", { name: /continue to organization setup/i }).click();
    await expect(memPage).toHaveURL(/\/onboarding/);
    await memPage.getByPlaceholder("Paste invitation token").fill(inviteToken);
    await memPage.getByRole("button", { name: /join workspace/i }).click();
    await expect(memPage).toHaveURL(/\/app$/);

    // Denied audit log & denied finance screens
    await memPage.goto("/app/audit", { waitUntil: "networkidle" });
    await expect(memPage.getByText("Permission required").first()).toBeVisible();
    await memPage.screenshot({
      path: shotPath("16-permission-denied-audit.png"),
      fullPage: false,
    });
    await memPage.goto("/app/finance", { waitUntil: "networkidle" });
    await expect(memPage.getByText("Permission required").first()).toBeVisible();
    await memCtx.close();

    // 11. Tenant Isolation: Separate Organization B cannot view Org A's project
    const tenantBCtx = await browser.newContext();
    const tenantBPage = await tenantBCtx.newPage();
    await tenantBPage.setViewportSize({ width: 1440, height: 900 });
    await tenantBPage.goto("/register");
    await tenantBPage.getByLabel(/full name/i).fill("Tenant B Owner");
    await tenantBPage.getByLabel(/work email/i).fill(tenantBEmail);
    await tenantBPage.getByLabel(/password/i).fill("StrongPass123!");
    await tenantBPage.getByRole("button", { name: /continue to organization setup/i }).click();
    await expect(tenantBPage).toHaveURL(/\/onboarding/);
    await tenantBPage.getByLabel(/organization name/i).fill(`Isolated Org ${uniq}`);
    await tenantBPage.getByLabel(/workspace slug/i).fill(`iso-${orgSlug}`);
    await tenantBPage
      .getByRole("button", { name: /initialize organization workspace/i })
      .click();
    await expect(tenantBPage).toHaveURL(/\/app$/);

    await tenantBPage.goto(projectUrl, { waitUntil: "networkidle" });
    await expect(
      tenantBPage.getByText(/Meridian Aerospace/i)
    ).toHaveCount(0);
    await tenantBCtx.close();

    expect(runtimeErrors).toEqual([]);
  });
});
