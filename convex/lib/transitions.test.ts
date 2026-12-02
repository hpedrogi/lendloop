import { describe, expect, it } from "vitest";
import { LOAN_STATUSES, type LoanStatus } from "./constants";
import { assertLoanTransition, canTransitionLoan } from "./transitions";

const ALLOWED: [LoanStatus, LoanStatus][] = [
  ["requested", "approved"],
  ["requested", "declined"],
  ["requested", "cancelled"],
  ["approved", "returned"],
];

describe("canTransitionLoan", () => {
  it.each(ALLOWED)("allows %s → %s", (from, to) => {
    expect(canTransitionLoan(from, to)).toBe(true);
  });

  const forbidden = LOAN_STATUSES.flatMap((from) =>
    LOAN_STATUSES.filter(
      (to) => !ALLOWED.some(([allowedFrom, allowedTo]) => allowedFrom === from && allowedTo === to),
    ).map((to): [LoanStatus, LoanStatus] => [from, to]),
  );

  it.each(forbidden)("forbids %s → %s", (from, to) => {
    expect(canTransitionLoan(from, to)).toBe(false);
  });
});

describe("assertLoanTransition", () => {
  it("passes for an allowed transition", () => {
    expect(() => assertLoanTransition("requested", "approved")).not.toThrow();
  });

  it("throws INVALID_TRANSITION for a forbidden one", () => {
    expect(() => assertLoanTransition("declined", "approved")).toThrow(/INVALID_TRANSITION/);
  });
});
