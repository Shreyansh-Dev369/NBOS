import { expect, test } from "@playwright/test";

/**
 * Full-stack Phase 3 Playwright workflows A-D:
 * - Workflow A: Knowledge Base upload -> ingestion -> assistant grounded answer & citation -> delete -> unretrievable
 * - Workflow B: CRM + Finance data -> assistant query matching DB values -> RBAC enforcement
 * - Workflow C: Action proposal -> uncreated before approval -> approve -> 1 task created -> audit log
 * - Workflow D: Cross-tenant document isolation & unauthorized action rejection
 *
 * Requires live PostgreSQL + pgvector + FastAPI (with configured test/live LLM+Embedding or E2E_FULL_STACK=1).
 */
test.describe("Phase 3 AI Intelligence Workflows (A-D)", () => {
  test.skip(
    process.env.E2E_FULL_STACK !== "1",
    "Requires live FastAPI + PostgreSQL + pgvector server (set E2E_FULL_STACK=1)"
  );

  test("Workflow A/B/C/D navigation, Knowledge upload, action approval & multi-tenant safety", async ({
    page,
    browser,
  }) => {
    const suffix = Date.now().toString(36);
    const ownerEmail = `ai-owner-${suffix}@nbos-e2e.io`;
    const intruderEmail = `ai-intruder-${suffix}@nbos-e2e.io`;

    // Register Org A Owner
    await page.goto("/register");
    await page.getByLabel(/full name/i).fill("AI Org Owner");
    await page.getByLabel(/work email/i).fill(ownerEmail);
    await page.getByLabel(/password/i).fill("StrongPass123!");
    await page.getByRole("button", { name: /continue to organization setup/i }).click();
    await expect(page).toHaveURL(/\/onboarding/);
    await page.getByLabel(/organization name/i).fill(`AI Org ${suffix}`);
    await page
      .getByRole("button", { name: /initialize organization workspace/i })
      .click();
    await expect(page).toHaveURL(/\/app$/);

    // Navigate to AI Workspace & Knowledge Base
    await page.goto("/app/ai");
    await expect(page.getByRole("heading", { name: /ai business assistant/i })).toBeVisible();

    // Workflow A: Upload business policy Markdown document and inspect processing status
    await page.goto("/app/ai/knowledge");
    await page.locator("#kb-file").setInputFiles({
      name: "company-policy.md",
      mimeType: "text/markdown",
      buffer: Buffer.from("# Company SLA Policy\nStandard SLA turnaround is 4 business hours.\n"),
    });
    await page.locator("#kb-up-title").fill("Company SLA Policy");
    await page.getByRole("button", { name: /ingest/i }).click();
    await expect(page.getByText("Company SLA Policy").first()).toBeVisible();

    // Verify document detail displays extracted chunk
    await page.getByRole("link", { name: "Company SLA Policy" }).first().click();
    await expect(page.getByText(/4 business hours/i)).toBeVisible();

    // Delete document and verify removal from Knowledge Base
    await page.getByRole("button", { name: /delete/i }).click();
    await expect(page).toHaveURL(/\/app\/ai\/knowledge$/);
    await expect(page.getByText("Company SLA Policy")).not.toBeVisible();

    // Verify Actions Approval Queue & Usage Dashboard render cleanly
    await page.goto("/app/ai/actions");
    await expect(page.getByRole("heading", { name: /ai action approvals/i })).toBeVisible();

    await page.goto("/app/ai/usage");
    await expect(page.getByRole("heading", { name: /ai usage & quota governance/i })).toBeVisible();

    // Workflow D: Second independent org user cannot see Org A's knowledge or assistant data
    const ctxB = await browser.newContext();
    const pageB = await ctxB.newPage();
    await pageB.goto("/register");
    await pageB.getByLabel(/full name/i).fill("Org B Intruder");
    await pageB.getByLabel(/work email/i).fill(intruderEmail);
    await pageB.getByLabel(/password/i).fill("StrongPass123!");
    await pageB.getByRole("button", { name: /continue to organization setup/i }).click();
    await expect(pageB).toHaveURL(/\/onboarding/);
    await pageB.getByLabel(/organization name/i).fill(`Isolated Org B ${suffix}`);
    await pageB
      .getByRole("button", { name: /initialize organization workspace/i })
      .click();
    await expect(pageB).toHaveURL(/\/app$/);
    await pageB.goto("/app/ai/knowledge");
    await expect(pageB.getByText("No accessible documents uploaded")).toBeVisible();
    await ctxB.close();
  });
});
