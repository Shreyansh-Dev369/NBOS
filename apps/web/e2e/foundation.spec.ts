import { expect, test } from "@playwright/test";

test("marketing homepage and auth navigation render cleanly", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: /one platform\. every business\. its own operating system\./i,
    })
  ).toBeVisible();

  await page.getByRole("link", { name: /create workspace/i }).first().click();
  await expect(page).toHaveURL(/\/register/);
  await expect(
    page.getByRole("heading", { name: /create your account/i })
  ).toBeVisible();
});
