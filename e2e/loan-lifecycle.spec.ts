import { expect, test } from "./support/fixtures";
import { listTool, pickDateRange, uniqueToolName } from "./support/tools";

test("a loan goes from request to approval to return", async ({ page: lender, pageAs }) => {
  const toolName = uniqueToolName("Ladder");
  await listTool(lender, toolName);
  const borrower = await pageAs("borrower");

  await test.step("the borrower requests the tool for two days", async () => {
    await borrower.goto("/tools");
    await borrower.getByRole("button", { name: `Request to borrow ${toolName}` }).click();
    const dialog = borrower.getByRole("dialog", { name: `Borrow ${toolName}` });
    await pickDateRange(dialog, 1, 1);
    await dialog.getByRole("button", { name: "Send request" }).click();
    await expect(dialog).toBeHidden();

    await borrower.goto("/requests");
    await expect(
      borrower.getByRole("list", { name: "Waiting for approval" }).getByText(toolName),
    ).toBeVisible();
  });

  await test.step("the lender approves it", async () => {
    await lender.goto("/incoming");
    await lender.getByRole("button", { name: `Approve ${toolName}` }).click();
    await expect(lender.getByRole("button", { name: `Approve ${toolName}` })).toHaveCount(0);

    await borrower.goto("/requests");
    await expect(
      borrower.getByRole("list", { name: "Borrowing" }).getByText(toolName),
    ).toBeVisible();
  });

  await test.step("the lender marks it returned and it is available again", async () => {
    await lender.goto("/incoming");
    await lender.getByRole("button", { name: `Mark ${toolName} as returned` }).click();
    const dialog = lender.getByRole("dialog", { name: `Mark ${toolName} as returned` });
    // The radio and its "5 stars" text are visually hidden; the star is the label.
    await dialog.locator("label").filter({ hasText: "5 stars" }).click();
    await expect(dialog.getByRole("radio", { name: "5 stars" })).toBeChecked();
    await dialog.getByRole("button", { name: "Save and mark as returned" }).click();
    await expect(dialog).toBeHidden();

    await borrower.goto("/requests");
    await expect(borrower.getByText(toolName)).toHaveCount(0);
    await borrower.goto("/tools");
    await expect(
      borrower.getByRole("article").filter({ hasText: toolName }).getByText("Available"),
    ).toBeVisible();
  });
});
