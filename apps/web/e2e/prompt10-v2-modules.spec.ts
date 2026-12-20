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

test("QA owner logs in once and inspects all NBOS V2 modules with zero errors", async ({
  page,
}) => {
  const { email, password } = loadQaEnv();
  expect(email).toBeTruthy();
  expect(password).toBeTruthy();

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

  await page.goto("http://127.0.0.1:3000/login");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/app/, { timeout: 15000 });

  const checks: Array<{ url: string; text: RegExp }> = [
    { url: "/app/hrms", text: /EMP-QA-001|Aarav Narayana/i },
    { url: "/app/payroll", text: /Non-Statutory Generic Rule Engine/i },
    { url: "/app/inventory", text: /Tracked SKUs/i },
    { url: "/app/warehouse", text: /Central Fulfillment Hub/i },
    { url: "/app/procurement", text: /Suppliers & Actual Performance/i },
    { url: "/app/supply-chain", text: /No external carrier/i },
    { url: "/app/marketing", text: /Enterprise Operations Launch/i },
    { url: "/app/helpdesk", text: /Invoice line-item export clarification/i },
    { url: "/app/bi", text: /Advanced Business Intelligence/i },
    { url: "/app/roles", text: /Configurable V2 Role Templates/i },
  ];

  for (const check of checks) {
    await page.goto(`http://127.0.0.1:3000${check.url}`, { waitUntil: "networkidle" });
    await expect(page.getByText(check.text).first()).toBeVisible({ timeout: 15000 });
  }

  expect(consoleErrors).toEqual([]);
  expect(badResponses).toEqual([]);
});
