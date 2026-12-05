import { expect, test } from "./support/fixtures";
import { listTool, uniqueToolName } from "./support/tools";

test("an admin removes another member's listing", async ({ page: lender, pageAs }) => {
  const toolName = uniqueToolName("Mower");
  await listTool(lender, toolName);
  const admin = await pageAs("admin");

  await admin.goto("/admin?tab=listings");
  await admin.getByRole("button", { name: `Remove ${toolName}` }).click();
  await admin.getByRole("dialog").getByRole("button", { name: "Remove listing" }).click();

  await expect(admin.getByRole("button", { name: `Remove ${toolName}` })).toHaveCount(0);
  const borrower = await pageAs("borrower");
  await borrower.goto("/tools");
  await expect(borrower.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(borrower.getByText(toolName)).toHaveCount(0);
});
