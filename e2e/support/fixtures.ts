import { clerk } from "@clerk/testing/playwright";
import { test as base, type Page } from "@playwright/test";
import { ACCOUNTS, type AccountKey } from "./accounts";

// Signs in with a one-time Clerk sign-in token (no password, no email code).
// Every test signs in fresh instead of reusing a saved storageState: a
// restored dev-instance session kept Clerk signed in but lost the Convex
// token on its first refresh, which made the journeys flaky.
async function signIn(page: Page, account: AccountKey): Promise<void> {
  await page.goto("/");
  await clerk.signIn({ page, emailAddress: ACCOUNTS[account].email });
}

type Options = {
  // Who the default `page` is signed in as; null keeps it signed out.
  account: AccountKey | null;
};

type Fixtures = {
  // A page signed in as another account, in its own browser context, so one
  // test can play both sides of a loan.
  pageAs: (account: AccountKey) => Promise<Page>;
};

export const test = base.extend<Options & Fixtures>({
  account: ["lender", { option: true }],
  page: async ({ page, account }, use) => {
    if (account !== null) {
      await signIn(page, account);
    }
    await use(page);
  },
  pageAs: async ({ browser }, use) => {
    const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = [];
    await use(async (account) => {
      const context = await browser.newContext();
      contexts.push(context);
      const page = await context.newPage();
      await signIn(page, account);
      return page;
    });
    await Promise.all(contexts.map((context) => context.close()));
  },
});

export { expect } from "@playwright/test";
