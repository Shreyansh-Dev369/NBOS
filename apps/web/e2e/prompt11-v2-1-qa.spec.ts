import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

function loadQaEnv(): { email: string; password: string } {
  const envPath = path.resolve(process.cwd(), "../../.env.qa");
  const lines = fs.readFileSync(envPath, "utf-8").split(/\r?\n/);
  const map: Record<string, string> = {};
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const idx = trimmed.indexOf("=");
    map[trimmed.slice(0, idx)] = trimmed.slice(idx + 1);
  }
  return {
    email: process.env.NBOS_QA_EMAIL || map.NBOS_QA_EMAIL || "",
    password: process.env.NBOS_QA_PASSWORD || map.NBOS_QA_PASSWORD || "",
  };
}

const SHOT_DIR =
  process.env.NBOS_QA_SHOT_DIR || path.resolve(process.cwd(), "test-results/qa-screenshots");

async function safeScreenshot(page: import("@playwright/test").Page, name: string, fullPage = true) {
  try {
    await page.screenshot({ path: path.join(SHOT_DIR, `${name}.png`), fullPage });
  } catch {
    await page.screenshot({ path: path.join(SHOT_DIR, `${name}.png`), fullPage: false });
  }
}

async function loginQa(page: import("@playwright/test").Page) {
  const { email, password } = loadQaEnv();
  expect(email).toBeTruthy();
  expect(password).toBeTruthy();
  await page.goto("http://127.0.0.1:3000/login");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/app/, { timeout: 20000 });
  await page.waitForLoadState("networkidle");
}

test("Prompt 11 V1 retakes + all 9 V2 routes + interactive V2.1 dialogs + mobile QA", async ({
  page,
}) => {
  test.setTimeout(240000);
  fs.mkdirSync(SHOT_DIR, { recursive: true });

  const consoleErrors: string[] = [];
  const badResponses: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("response", (resp) => {
    if (resp.status() >= 400 && !resp.url().includes("favicon")) {
      badResponses.push(`${resp.status()} ${resp.url()}`);
    }
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(10000);
  await loginQa(page);

  const visitRoute = async (url: string, waitText: RegExp, shotName?: string) => {
    const navLink = page.locator(`aside a[href="${url}"], nav a[href="${url}"]`).first();
    if ((await navLink.count()) > 0 && (await navLink.isVisible())) {
      await navLink.click();
    } else {
      await page.goto(`http://127.0.0.1:3000${url}`, { waitUntil: "networkidle" });
    }
    await page.waitForURL(new RegExp(`${url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`), {
      timeout: 15000,
    });
    await page.waitForLoadState("networkidle");
    await expect(page.getByText(waitText).first()).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(350);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
    );
    expect(overflow, `Desktop horizontal overflow detected on ${url}`).toBe(false);

    if (shotName) {
      await safeScreenshot(page, shotName, true);
    }
  };

  // Batch 1: All 9 V2 routes + interactive V2.1 dialogs (~55 API calls, well under 120/min)
  const v2Routes: Array<{ url: string; wait: RegExp; shot: string }> = [
    { url: "/app/hrms", wait: /EMP-QA-001|Aarav Narayana/i, shot: "v2-hrms" },
    { url: "/app/payroll", wait: /PAY-7BBFCA|Payroll Runs/i, shot: "v2-payroll" },
    { url: "/app/inventory", wait: /NBOS-EDGE-100|QA-SENSOR-100/i, shot: "v2-inventory" },
    { url: "/app/warehouse", wait: /Central Fulfillment Hub/i, shot: "v2-warehouse" },
    { url: "/app/procurement", wait: /Apex Hardware Components Ltd/i, shot: "v2-procurement" },
    { url: "/app/supply-chain", wait: /QA-TRK-001/i, shot: "v2-supply-chain" },
    { url: "/app/marketing", wait: /Enterprise Operations Launch/i, shot: "v2-marketing" },
    { url: "/app/helpdesk", wait: /Invoice line-item export clarification/i, shot: "v2-helpdesk" },
    { url: "/app/bi", wait: /13,493\.40|4,950\.00|Data Source:/i, shot: "v2-bi" },
  ];
  for (const r of v2Routes) {
    await visitRoute(r.url, r.wait, r.shot);
  }

  // Interactive checks on already-loaded tabs (minimal extra API calls)
  await visitRoute("/app/payroll", /PAY-7BBFCA|Payroll Runs/i);
  await page.getByRole("button", { name: /Review/i }).first().click();
  const payrollDialog = page.getByRole("dialog");
  await expect(payrollDialog.getByText(/Payroll Review/i)).toBeVisible({ timeout: 10000 });
  await expect(payrollDialog.getByText(/Non-Statutory Generic Rules/i)).toBeVisible();
  await expect(payrollDialog.getByRole("columnheader", { name: /^Net$/i })).toBeVisible();
  await safeScreenshot(page, "v2-1-payroll-review", false);
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("tab", { name: /Components/i }).click();
  await expect(page.getByRole("button", { name: /New Component/i })).toBeVisible();
  await page.getByRole("tab", { name: /Adjustments/i }).click();
  await expect(page.getByText(/Compensation Adjustments/i)).toBeVisible();

  await visitRoute("/app/helpdesk", /Invoice line-item export clarification/i);
  await page.getByRole("button", { name: /Inspect/i }).first().click();
  const helpdeskDialog = page.getByRole("dialog");
  await expect(helpdeskDialog.getByText(/Attachments/i)).toBeVisible({ timeout: 10000 });
  await expect(
    helpdeskDialog.getByText(/Customer-Visible Reply|Internal Investigation Note/i)
  ).toBeVisible();
  await safeScreenshot(page, "v2-1-helpdesk-ticket", false);
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("tab", { name: /SLA & Escalations/i }).click();
  await expect(page.getByText(/SLA Policies/i)).toBeVisible();
  await expect(page.getByText(/Escalation Rules/i)).toBeVisible();

  // Wait for 1-minute production rate-limit window reset before Batch 2 (never weakening limiter!)
  await page.waitForTimeout(62000);

  // Batch 2: V1 chart fix verification + Projects/AI/Roles + HRMS/Procurement dialogs + CRM deal
  await visitRoute("/app", /Attention & Action Center/i, "v1-overview-fixed");
  await visitRoute("/app/finance", /Monthly Cash-Basis Income/i, "v1-finance-fixed");
  await visitRoute("/app/projects", /PRJ-/i, "v1-projects-hydrated");
  await visitRoute("/app/ai", /Ask about authorized business data|AI Provider/i, "v1-ai-hydrated");
  await visitRoute("/app/roles", /Configurable V2 Role Templates/i, "v1-roles");

  await visitRoute("/app/hrms", /EMP-QA-001|Aarav Narayana/i);
  await page.getByRole("button", { name: /^Docs$/i }).first().click();
  await expect(
    page.getByRole("dialog").getByRole("heading", { name: /Employee Documents/i })
  ).toBeVisible({ timeout: 10000 });
  await expect(page.getByRole("dialog").getByText(/Loading/i)).toHaveCount(0, {
    timeout: 10000,
  });
  await safeScreenshot(page, "v2-1-hrms-docs", false);
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("tab", { name: /Attendance/i }).click();
  await expect(page.getByText(/Attendance Corrections/i)).toBeVisible({ timeout: 10000 });

  await visitRoute("/app/procurement", /Apex Hardware Components Ltd/i);
  await page.getByRole("button", { name: /^Docs$/i }).first().click();
  await expect(
    page.getByRole("dialog").getByRole("heading", { name: /Supplier Documents/i })
  ).toBeVisible({ timeout: 10000 });
  await expect(page.getByRole("dialog").getByText(/Loading/i)).toHaveCount(0, {
    timeout: 10000,
  });
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("tab", { name: /RFQs & Quotes/i }).click();
  await expect(page.getByRole("button", { name: /New RFQ/i })).toBeVisible();
  await safeScreenshot(page, "v2-1-procurement-rfq", false);

  await visitRoute("/app/crm", /Pipeline|Leads|Deals/i);
  const firstDealLink = page.locator('a[href^="/app/crm/deals/"]').first();
  if ((await firstDealLink.count()) > 0) {
    await firstDealLink.click();
    await page.waitForLoadState("networkidle");
    await expect(page.getByText(/Inventory Reservation/i)).toBeVisible({ timeout: 15000 });
    await safeScreenshot(page, "v2-1-crm-deal", false);
  }

  // Wait for clean rate-limit window before Mobile viewport checks
  await page.waitForTimeout(62000);
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileChecks: Array<{ url: string; wait: RegExp; shot: string }> = [
    { url: "/app/hrms", wait: /EMP-QA-001|Aarav Narayana/i, shot: "mobile-hrms" },
    { url: "/app/payroll", wait: /PAY-7BBFCA|Payroll Runs/i, shot: "mobile-payroll" },
    { url: "/app/procurement", wait: /Apex Hardware Components Ltd/i, shot: "mobile-procurement" },
    { url: "/app/helpdesk", wait: /Invoice line-item export clarification/i, shot: "mobile-helpdesk" },
    { url: "/app/bi", wait: /13,493\.40|4,950\.00|Data Source:/i, shot: "mobile-bi" },
  ];
  for (const m of mobileChecks) {
    await page.goto(`http://127.0.0.1:3000${m.url}`, { waitUntil: "networkidle" });
    await expect(page.getByText(m.wait).first()).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(350);
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
    );
    expect(mobileOverflow, `Mobile horizontal overflow detected on ${m.url}`).toBe(false);
    await safeScreenshot(page, m.shot, false);
  }

  expect(consoleErrors).toEqual([]);
  expect(badResponses).toEqual([]);
});
