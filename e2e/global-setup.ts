import { clerkSetup } from "@clerk/testing/playwright";

// Runs once in Playwright's main process, before any worker starts: it loads
// .env.local and fetches a Clerk testing token, which lets the browser sign in
// without bot protection getting in the way. Workers inherit both through
// process.env, which is why this cannot live in a setup test.
export default async function globalSetup(): Promise<void> {
  await clerkSetup();
}
