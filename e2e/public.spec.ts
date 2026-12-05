import { expect, test } from "./support/fixtures";

test.use({ account: null });

test.describe("signed-out visitor", () => {
  test("sees the landing page, the public catalog and a sign-in button", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByText("LendLoop").first()).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Available in the neighborhood" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Sign in to lend or borrow" }).first(),
    ).toBeVisible();
  });

  // proxy.ts only redirects; the data is still guarded by Convex.
  test("is sent to sign in when opening the app area", async ({ page }) => {
    await page.goto("/tools");

    await expect(page).not.toHaveURL(/\/tools$/);
    await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  });
});
