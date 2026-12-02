import { ConvexError } from "convex/values";
import type { ErrorCode, LoanStatus } from "./constants";

// The whole loan lifecycle in one place. Every status change goes through
// assertLoanTransition, so a new rule only needs adding here.
const ALLOWED_TRANSITIONS: Record<LoanStatus, readonly LoanStatus[]> = {
  requested: ["approved", "declined", "cancelled"],
  approved: ["returned"],
  declined: [],
  returned: [],
  cancelled: [],
};

export function canTransitionLoan(from: LoanStatus, to: LoanStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertLoanTransition(from: LoanStatus, to: LoanStatus): void {
  if (!canTransitionLoan(from, to)) {
    throw new ConvexError({ code: "INVALID_TRANSITION" satisfies ErrorCode });
  }
}
