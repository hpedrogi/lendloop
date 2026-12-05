import { expect, test } from "./support/fixtures";
import { listTool, uniqueToolName } from "./support/tools";

// The UI only mirrors the rules; Convex enforces them (see convex/*.test.ts).
test.describe("roles in the UI", () => {
  test("a regular member has no admin link and is turned away from /admin", async ({ page }) => {
    await page.goto("/tools");
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);

    await page.goto("/admin");

    await expect(page.getByRole("heading", { name: "Admins only" })).toBeVisible();
  });

  test("a member cannot request their own tool", async ({ page }) => {
    const toolName = uniqueToolName("Saw");
    await listTool(page, toolName);

    await page.goto("/tools");

    await expect(page.getByRole("button", { name: `Request to borrow ${toolName}` })).toHaveCount(
      0,
    );
  });
});
