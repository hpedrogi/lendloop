import { expect, test } from "./support/fixtures";
import { listTool, uniqueToolName } from "./support/tools";

test("a member lists a tool with a photo and neighbors see it as available", async ({
  page,
  pageAs,
}) => {
  const toolName = uniqueToolName("Drill");

  await listTool(page, toolName);

  const borrower = await pageAs("borrower");
  await borrower.goto("/tools");
  const card = borrower.getByRole("article").filter({ hasText: toolName });
  await expect(card).toBeVisible();
  await expect(card.getByText("Available")).toBeVisible();
  await expect(card.getByRole("img")).toBeVisible();
});
