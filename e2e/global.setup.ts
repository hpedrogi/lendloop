import { clerk } from "@clerk/testing/playwright";
import { expect, test as setup } from "@playwright/test";
import { ACCOUNTS, type AccountKey } from "./support/accounts";
import { createTestAccount, deleteTestAccount, findTestAccountIds } from "./support/clerk-users";
import { runConvexFunction } from "./support/convex";

setup.describe.configure({ mode: "serial" });

const clerkIds: Partial<Record<AccountKey, string>> = {};

// A crashed run can leave accounts and data behind; start from a clean slate.
setup("remove leftovers from a previous run", async () => {
  const leftoverIds = await findTestAccountIds();
  if (leftoverIds.length > 0) {
    runConvexFunction("seed:clearE2eData", { clerkIds: leftoverIds });
  }
  for (const key of Object.keys(ACCOUNTS) as AccountKey[]) {
    await deleteTestAccount(key);
  }
});

// Signing in once creates each member's Convex row, which the admin role
// needs before it can be granted.
for (const key of Object.keys(ACCOUNTS) as AccountKey[]) {
  setup(`create and sync the ${key}`, async ({ page }) => {
    clerkIds[key] = await createTestAccount(key);

    await page.goto("/");
    await clerk.signIn({ page, emailAddress: ACCOUNTS[key].email });
    await page.goto("/listings");

    // This text needs the member synced and an authenticated Convex query.
    await expect(page.getByText("You are not lending any tools yet.")).toBeVisible();
  });
}

// Roles are granted only from the CLI, the same path a real admin takes.
setup("grant the admin role", async () => {
  const clerkId = clerkIds.admin;
  if (clerkId === undefined) {
    throw new Error("The admin account was not created");
  }
  // The member row appears once the app's first sync lands, so retry briefly.
  await expect(() => runConvexFunction("users:setRole", { clerkId, role: "admin" })).toPass({
    timeout: 15_000,
  });
});
