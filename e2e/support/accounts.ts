import { E2E_EMAIL_SUFFIX } from "../../convex/lib/constants";

// The three Clerk test accounts the journeys act as. They are created by the
// setup and deleted by the teardown on every run, so nothing is left behind
// in the Clerk dev instance or the Convex deployment.
export const ACCOUNTS = {
  lender: { firstName: "E2E", lastName: "Lender", email: `e2e-lender${E2E_EMAIL_SUFFIX}` },
  borrower: { firstName: "E2E", lastName: "Borrower", email: `e2e-borrower${E2E_EMAIL_SUFFIX}` },
  admin: { firstName: "E2E", lastName: "Admin", email: `e2e-admin${E2E_EMAIL_SUFFIX}` },
} as const;

export type AccountKey = keyof typeof ACCOUNTS;
