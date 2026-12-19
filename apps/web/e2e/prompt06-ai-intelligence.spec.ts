import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR = path.resolve(
  __dirname,
  "../../../docs/qa/prompt-06/screenshots"
);

function saveShotPath(filename: string): string {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  return path.join(SCREENSHOT_DIR, filename);
}

test.describe("Prompt 06 AI Intelligence Full-Stack E2E & Visual QA", () => {
  test.skip(
    process.env.E2E_FULL_STACK !== "1",
    "Requires live FastAPI + Next.js full-stack backend (set E2E_FULL_STACK=1)"
  );

  test("verifies Knowledge, Agents, Actions, MCP server discovery/exec, Workflows, AI Admin, RBAC & screenshots", async ({
    page,
    browser,
  }) => {
    test.setTimeout(180_000);
    const suffix = Date.now();
    const ownerEmail = `p6-owner-${suffix}@nbos-e2e.io`;
    const empEmail = `p6-emp-${suffix}@nbos-e2e.io`;
    const orgName = `Atelier Intelligence ${suffix}`;

    // 1. Register Owner + Initialize Organization
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/register");
    await page.getByLabel(/full name/i).fill("P6 Principal Architect");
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

    // 2. AI Assistant (Light, Dark, Provider-Unconfigured state)
    await page.goto("/app/ai");
    await expect(page.locator("#ai-prompt")).toBeVisible();
    await expect(page.getByText(/LLM: Unconfigured/i)).toBeVisible();
    await page.screenshot({
      path: saveShotPath("01-ai-assistant-light.png"),
      fullPage: true,
    });

    const themeBtn = page.getByRole("button", { name: /switch to dark theme|theme/i }).first();
    if (await themeBtn.isVisible().catch(() => false)) {
      await themeBtn.click();
      await page.waitForTimeout(250);
      await page.screenshot({
        path: saveShotPath("02-ai-assistant-dark.png"),
        fullPage: true,
      });
      await themeBtn.click();
      await page.waitForTimeout(200);
    }

    // Mobile Assistant screenshot
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    await page.screenshot({
      path: saveShotPath("14-mobile-assistant.png"),
      fullPage: false,
    });

    // 3. Knowledge Management (Mobile + Desktop + Collection + Paste + Version History + SSRF block)
    await page.goto("/app/ai/knowledge");
    await expect(page.locator("#kb-paste-title")).toBeVisible();
    await page.screenshot({
      path: saveShotPath("15-mobile-knowledge.png"),
      fullPage: false,
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("button", { name: /new collection/i }).click();
    await page.locator("#coll-name").fill("Security & Governance");
    await page.locator("#coll-desc").fill("Verified operational governance policies.");
    await page.getByRole("button", { name: /create collection/i }).click();
    await expect(
      page.locator("#kb-paste-coll option", { hasText: "Security & Governance" })
    ).toHaveCount(1);
    await page.locator("#kb-paste-coll").selectOption({ label: "Security & Governance" });

    await page.locator("#kb-paste-title").fill("Data Governance Policy");
    await page
      .locator("#kb-paste-body")
      .fill("# Governance\nAll customer exports require dual approval.");
    await page.getByRole("button", { name: /index pasted text/i }).click();
    await expect(page.getByText("Data Governance Policy").first()).toBeVisible();

    // Verify SSRF block via URL tab
    await page.getByRole("tab", { name: /public url/i }).click();
    await page.locator("#kb-url-input").fill("http://127.0.0.1:8000/api/v1/health");
    await page.getByRole("button", { name: /fetch & index url/i }).click();
    await expect(page.getByRole("alert").filter({ hasText: /ssrf|loopback|blocked/i })).toBeVisible();

    await page.screenshot({
      path: saveShotPath("03-knowledge-overview.png"),
      fullPage: true,
    });

    // Open Knowledge detail & verify Edit creates v2 immutable snapshot
    await page.getByRole("link", { name: "Data Governance Policy" }).first().click();
    await expect(page).toHaveURL(/\/app\/ai\/knowledge\/.+/);
    await expect(page.getByText("Version History (1)")).toBeVisible();
    await page.screenshot({
      path: saveShotPath("05-knowledge-processing-state.png"),
      fullPage: true,
    });

    await page.getByRole("button", { name: /^edit$/i }).click();
    await page
      .locator("#kb-edit-content")
      .fill("# Governance v2\nDual approval plus quarterly audit required.");
    await page.getByRole("button", { name: /save & re-index/i }).click();
    await expect(page.getByText("Version History (2)")).toBeVisible();
    await page.screenshot({
      path: saveShotPath("04-knowledge-collection-detail.png"),
      fullPage: true,
    });

    // 4. Agents & Tool Registry + Explicit Provider-Unconfigured Banner State
    await page.goto("/app/ai/agents");
    await expect(
      page.getByRole("heading", { name: "Business Intelligence Agent", exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Finance Assistant/i }).first()
    ).toBeVisible();
    await expect(
      page.getByText(/AI provider not configured on the server/i)
    ).toBeVisible();
    await page.screenshot({
      path: saveShotPath("17-provider-unconfigured-state.png"),
      fullPage: false,
    });
    await page.screenshot({
      path: saveShotPath("06-agents-overview.png"),
      fullPage: true,
    });
    await page.getByRole("tab", { name: /internal tool registry/i }).click();
    await expect(page.getByText("create_project").first()).toBeVisible();
    await page.screenshot({
      path: saveShotPath("07-agent-execution-detail.png"),
      fullPage: true,
    });

    const apiBase =
      process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000";
    // 5. Stage an Action Proposal via API in browser session, screenshot & approve
    const activeOrgId = await page.evaluate(async (baseUrl) => {
      const apiBase = baseUrl;
      const csrf =
        document.cookie
          .split(";")
          .map((s) => s.trim())
          .find((c) => c.startsWith("nbos_csrf_token="))
          ?.split("=")[1] ?? "";
      const ref = await fetch(`${apiBase}/api/v1/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-NBOS-CSRF": decodeURIComponent(csrf),
        },
      });
      if (!ref.ok) return null;
      const sess = await ref.json();
      const token = sess.access_token;
      if (!token) return null;
      const meResp = await fetch(`${apiBase}/api/v1/auth/me`, {
        credentials: "include",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!meResp.ok) return null;
      const me = await meResp.json();
      const orgId = me.memberships?.[0]?.organization_id;
      if (!orgId) return null;
      const propResp = await fetch(
        `${apiBase}/api/v1/organizations/${orgId}/ai/actions`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            "X-NBOS-CSRF": decodeURIComponent(csrf),
          },
          body: JSON.stringify({
            action_type: "create_task",
            preview_summary: "E2E Staged Operations Task",
            reason: "Verify payload-bound approval flow",
            arguments: { title: "Verify E2E Staging", priority: "high" },
          }),
        }
      );
      if (!propResp.ok) return null;
      return orgId;
    }, apiBase);
    expect(activeOrgId).toBeTruthy();

    await page.goto("/app/ai/actions");
    await expect(page.getByText("E2E Staged Operations Task").first()).toBeVisible();
    await page.screenshot({
      path: saveShotPath("08-pending-approval.png"),
      fullPage: true,
    });
    await page.getByRole("button", { name: /approve & execute/i }).first().click();
    await expect(page.getByText("executed").first()).toBeVisible();

    // 6. Real Local FastMCP Server Discovery & Execution
    const mcpScriptPath = path.resolve(
      __dirname,
      "../../../apps/api/tests/mcp_test_server.py"
    );
    const winPython = path.resolve(
      __dirname,
      "../../../apps/api/.venv/Scripts/python.exe"
    );
    const unixPython = path.resolve(
      __dirname,
      "../../../apps/api/.venv/bin/python"
    );
    const pythonExePath = fs.existsSync(winPython)
      ? winPython
      : fs.existsSync(unixPython)
        ? unixPython
        : "python3";
    await page.goto("/app/integrations");
    await expect(page.getByText("MCP Server Connections")).toBeVisible();
    await page.getByRole("button", { name: /add mcp server/i }).click();
    await page.locator("#mcp-name").fill("Real Local Fulfillment MCP");
    await page.locator("#mcp-slug").fill(`mcp-local-${suffix}`);
    await page.locator("#mcp-transport").selectOption("stdio");
    await page.locator("#mcp-cmd").fill(pythonExePath);
    await page.locator("#mcp-args").fill(mcpScriptPath);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /register mcp server/i })
      .click();

    await expect(page.getByText("Real Local Fulfillment MCP").first()).toBeVisible();
    await page.getByRole("button", { name: /discover tools/i }).first().click();
    await expect(page.getByText("Connected").first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("lookup_order_eta").first()).toBeVisible();

    // Tool defaults to Blocked -> allowlist lookup_order_eta specifically & execute live!
    const etaRow = page.locator("tr", { hasText: "lookup_order_eta" }).first();
    await expect(etaRow).toBeVisible();
    await etaRow.getByRole("button", { name: /blocked/i }).click();
    await expect(etaRow.getByRole("button", { name: /^run$/i })).toBeEnabled();
    await etaRow.getByRole("button", { name: /^run$/i }).click();
    await page.locator("#mcp-run-args").fill('{"order_ref": "SO-900"}');
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /execute tool/i })
      .click();
    await expect(
      page.getByRole("dialog").getByText("ok", { exact: true })
    ).toBeVisible({ timeout: 15_000 });
    await page.screenshot({
      path: saveShotPath("09-mcp-integration-settings.png"),
      fullPage: true,
    });
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /^close$/i })
      .click();

    // 7. Workflows: Draft -> Create -> Real CRM lead.created Trigger -> Execution History
    await page.goto("/app/ai/workflows");
    await expect(page.locator("#wf-goal-input")).toBeVisible();
    await page
      .locator("#wf-goal-input")
      .fill("When a new CRM lead is created, create a follow up task");
    await page.getByRole("button", { name: /draft structured rule/i }).click();
    await expect(page.locator("#wf-name")).toBeVisible();
    await page.locator("#wf-name").fill("Inbound Lead Auto Task");
    const wfSwitch = page.getByRole("switch", {
      name: /enable workflow immediately/i,
    });
    if ((await wfSwitch.getAttribute("aria-checked")) !== "true") {
      await wfSwitch.click();
    }
    await page.screenshot({
      path: saveShotPath("11-workflow-configuration.png"),
      fullPage: true,
    });
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /save workflow/i })
      .click();
    await expect(page.getByText("Inbound Lead Auto Task").first()).toBeVisible();
    await page.screenshot({
      path: saveShotPath("10-workflow-overview.png"),
      fullPage: true,
    });

    // Trigger real CRM lead creation
    await page.goto("/app/crm");
    await page.getByRole("button", { name: /new lead/i }).click();
    await page.locator("#l-name").fill(`Workflow Trigger Lead ${suffix}`);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /create record/i })
      .click();
    await page.getByRole("button", { name: /^leads/i }).first().click();
    await expect(page.getByText(`Workflow Trigger Lead ${suffix}`).first()).toBeVisible();

    await page.goto("/app/ai/workflows");
    await page.getByRole("tab", { name: /execution history/i }).click();
    await expect(page.getByText("lead.created").first()).toBeVisible();
    await expect(page.getByText("succeeded").first()).toBeVisible();
    await page.screenshot({
      path: saveShotPath("12-workflow-execution-history.png"),
      fullPage: true,
    });

    // 8. AI Administration & Model Registry
    await page.goto("/app/ai/usage");
    await expect(
      page.getByRole("heading", { name: /AI Model & Embedding Registry/i })
    ).toBeVisible();
    await page.screenshot({
      path: saveShotPath("13-ai-administration.png"),
      fullPage: true,
    });

    // 9. Permission-Restricted State (Employee without ai.workflows.read)
    await page.goto("/app/team");
    const roleSelect = page.locator("#invite-role");
    const empOpt = await roleSelect
      .locator("option", { hasText: /Employee/i })
      .first()
      .getAttribute("value");
    if (empOpt) await roleSelect.selectOption(empOpt);
    await page.getByLabel(/email address/i).fill(empEmail);
    await page.getByRole("button", { name: /send invite/i }).click();
    const tokenBanner = page
      .getByText(/Invitation token generated/i)
      .locator("..")
      .locator("p.nbos-mono");
    await expect(tokenBanner).toBeVisible();
    const invToken = (await tokenBanner.innerText()).trim();

    const empCtx = await browser.newContext();
    const empPage = await empCtx.newPage();
    await empPage.setViewportSize({ width: 1440, height: 900 });
    await empPage.goto("/register");
    await empPage.getByLabel(/full name/i).fill("Restricted Staff");
    await empPage.getByLabel(/work email/i).fill(empEmail);
    await empPage.getByLabel(/password/i).fill("StrongPass123!");
    await empPage
      .getByRole("button", { name: /continue to organization setup/i })
      .click();
    await expect(empPage).toHaveURL(/\/onboarding/);
    await empPage.getByPlaceholder("Paste invitation token").fill(invToken);
    await empPage.getByRole("button", { name: /join workspace/i }).click();
    await expect(empPage).toHaveURL(/\/app$/);

    await empPage.goto("/app/ai/workflows");
    await expect(empPage.getByText(/ai\.workflows\.read/i)).toBeVisible();
    await empPage.screenshot({
      path: saveShotPath("16-permission-restricted-state.png"),
      fullPage: true,
    });
    await empCtx.close();
  });
});
