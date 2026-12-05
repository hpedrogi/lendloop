import { test as teardown } from "@playwright/test";
import { ACCOUNTS, type AccountKey } from "./support/accounts";
import { deleteTestAccount, findTestAccountIds } from "./support/clerk-users";
import { runConvexFunction } from "./support/convex";

// Removes everything the run created: the Convex data first (it is found
// through the Clerk ids), then the Clerk accounts themselves.
teardown("delete the test accounts and their data", async () => {
  const clerkIds = await findTestAccountIds();
  if (clerkIds.length > 0) {
    runConvexFunction("seed:clearE2eData", { clerkIds });
  }
  for (const key of Object.keys(ACCOUNTS) as AccountKey[]) {
    await deleteTestAccount(key);
  }
});
