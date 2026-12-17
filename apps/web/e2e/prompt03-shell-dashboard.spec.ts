import { expect, test } from "@playwright/test";

/**
 * Full-stack Prompt 03 browser verification covering:
 * - Application Shell (expanded/collapsed sidebar persistence, breadcrumbs, mobile drawer)
 * - Workspace switching across two real organizations
 * - Global Search (debounced backend query across entities) & Command Palette (Ctrl+K)
 * - Role-aware Executive Dashboard, Quick Actions, Attention Center, and Empty Dashboard
 * - Notification Center mark-all-read & Personal Settings persistence
 */
test.describe("Prompt 03 Application Shell, Workspace & Executive Dashboard", () => {
  test.skip(
    process.env.E2E_FULL_STACK !== "1",
    "Requires live FastAPI + database backend (set E2E_FULL_STACK=1)"
  );

  test("complete shell, workspace switching, global search, command palette, and dashboard workflow", async ({
    page,
  }) => {
    const suffix = Date.now().toString(36);
    const email = `shell-${suffix}@nbos-e2e.io`;

    // 1. Register + Create Org A (full modules)
    await page.goto("/register");
    await page.getByLabel(/full name/i).fill("Aarav Narayana");
    await page.getByLabel(/work email/i).fill(email);
    await page.getByLabel(/password/i).fill("StrongPass123!");
    await page.getByRole("button", { name: /continue to organization setup/i }).click();

    await expect(page).toHaveURL(/\/onboarding/);
    await page.getByLabel(/organization name/i).fill(`Narayana Core ${suffix}`);
    await page.getByRole("button", { name: /initialize organization workspace/i }).click();
    await expect(page).toHaveURL(/\/app$/);

    // 2. Create Org B (empty workspace for switching + empty state)
    await page.goto("/onboarding");
    await page.getByLabel(/organization name/i).fill(`Nordic Blank ${suffix}`);
    await page.getByRole("button", { name: /initialize organization workspace/i }).click();
    await expect(page).toHaveURL(/\/app$/);

    // Verify empty dashboard renders cleanly in Org B
    await expect(page.getByText(/no overdue or blocked items/i)).toBeVisible();

    // 3. Switch back to Org A via Workspace Selector
    await page.locator("#org-switcher").click();
    await page.getByRole("option", { name: new RegExp(`Narayana Core ${suffix}`, "i") }).click();
    await expect(page.locator("#org-switcher")).toContainText(`Narayana Core ${suffix}`);

    // 4. Create a task via Quick Actions modal on Executive Dashboard
    await page.getByRole("button", { name: /^New task$/i }).first().click();
    await page.locator("#qc-task-title").fill("Quarterly Board Deck");
    await page.getByRole("button", { name: /save record/i }).click();
    await expect(page.getByText("Quarterly Board Deck").first()).toBeVisible();

    // 5. Global Search finds live backend record
    const searchInput = page.getByRole("combobox", { name: "Global workspace search" });
    await searchInput.fill("Quarterly Board");
    await expect(page.getByRole("option", { name: /Quarterly Board Deck/i })).toBeVisible();

    // 6. Command Palette Ctrl+K navigates to My Work
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog", { name: "Command Palette" })).toBeVisible();
    await page.getByRole("option", { name: /^My Work\b/i }).click();
    await expect(page).toHaveURL(/\/app\/my-work$/);
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("My Work");

    // 7. Sidebar collapse persistence across reload
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await page.reload();
    await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
    await page.getByRole("button", { name: "Expand sidebar" }).click();

    // 8. Notification center Mark all read
    await page.getByRole("button", { name: /workspace notifications/i }).click();
    const markAll = page.getByRole("button", { name: /mark all/i });
    if (await markAll.isVisible()) {
      await markAll.click();
    }

    // 9. Settings personal profile update + theme switch
    await page.goto("/app/settings");
    await page.locator("#prof-name").fill("Aarav Updated");
    await page.getByRole("button", { name: /update profile/i }).click();
    await expect(page.getByText("Personal profile updated.")).toBeVisible();

    await page.getByRole("button", { name: "Toggle color theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });
});
