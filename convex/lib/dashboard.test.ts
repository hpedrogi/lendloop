import { describe, expect, it } from "vitest";
import { summarizeLoans, type DashboardLoan } from "./dashboard";

const TODAY = "2026-12-02";
const WINDOW_DAYS = 30;

function loan(overrides: Partial<DashboardLoan> = {}): DashboardLoan {
  return {
    requestedDate: TODAY,
    startDate: "2026-12-10",
    endDate: "2026-12-12",
    status: "requested",
    category: "garden",
    ...overrides,
  };
}

describe("summarizeLoans", () => {
  it("returns zeros, null averages and an empty day for every day of the window", () => {
    const summary = summarizeLoans([], TODAY, WINDOW_DAYS);

    expect(summary.requestCount).toBe(0);
    expect(summary.averageLoanDays).toBeNull();
    expect(summary.approvalRate).toBeNull();
    expect(summary.averageReturnRating).toBeNull();
    expect(summary.requestsPerDay).toHaveLength(WINDOW_DAYS);
    expect(summary.requestsPerDay.every((day) => day.count === 0)).toBe(true);
    expect(summary.loansByCategory).toEqual([]);
  });

  it("starts the window so that it ends today", () => {
    const summary = summarizeLoans([], TODAY, WINDOW_DAYS);

    expect(summary.windowStart).toBe("2026-11-03");
    expect(summary.requestsPerDay[0].date).toBe("2026-11-03");
    expect(summary.requestsPerDay.at(-1)?.date).toBe(TODAY);
  });

  it("counts requests per day in chronological order", () => {
    const loans = [
      loan({ requestedDate: "2026-12-01" }),
      loan({ requestedDate: TODAY }),
      loan({ requestedDate: "2026-12-01" }),
    ];

    const summary = summarizeLoans(loans, TODAY, WINDOW_DAYS);

    expect(summary.requestCount).toBe(3);
    expect(summary.requestsPerDay.slice(-2)).toEqual([
      { date: "2026-12-01", count: 2 },
      { date: TODAY, count: 1 },
    ]);
  });

  it("ignores loans requested outside the window", () => {
    const loans = [loan({ requestedDate: "2026-11-02" }), loan({ requestedDate: "2026-12-03" })];

    const summary = summarizeLoans(loans, TODAY, WINDOW_DAYS);

    expect(summary.requestCount).toBe(0);
    expect(summary.loansByStatus.every((entry) => entry.count === 0)).toBe(true);
  });

  it("counts both the first and the last day in the loan length", () => {
    const loans = [loan({ status: "approved", startDate: "2026-12-01", endDate: "2026-12-03" })];

    expect(summarizeLoans(loans, TODAY, WINDOW_DAYS).averageLoanDays).toBe(3);
  });

  it("averages the length of approved and returned loans only", () => {
    const loans = [
      loan({ status: "approved", startDate: "2026-12-01", endDate: "2026-12-01" }),
      loan({ status: "returned", startDate: "2026-12-01", endDate: "2026-12-04" }),
      loan({ status: "requested", startDate: "2026-12-01", endDate: "2026-12-30" }),
      loan({ status: "declined", startDate: "2026-12-01", endDate: "2026-12-30" }),
      loan({ status: "cancelled", startDate: "2026-12-01", endDate: "2026-12-30" }),
    ];

    expect(summarizeLoans(loans, TODAY, WINDOW_DAYS).averageLoanDays).toBe(2.5);
  });

  it("has no approval rate until a lender has decided a request", () => {
    const loans = [loan({ status: "requested" }), loan({ status: "cancelled" })];

    expect(summarizeLoans(loans, TODAY, WINDOW_DAYS).approvalRate).toBeNull();
  });

  it("rates approved and returned loans against every decided one, ignoring cancellations", () => {
    const loans = [
      loan({ status: "approved" }),
      loan({ status: "returned" }),
      loan({ status: "returned" }),
      loan({ status: "declined" }),
      loan({ status: "cancelled" }),
      loan({ status: "requested" }),
    ];

    expect(summarizeLoans(loans, TODAY, WINDOW_DAYS).approvalRate).toBe(0.75);
  });

  it("averages return ratings only over loans that have one", () => {
    const loans = [
      loan({ status: "returned", returnRating: 5 }),
      loan({ status: "returned", returnRating: 4 }),
      loan({ status: "returned" }),
    ];

    expect(summarizeLoans(loans, TODAY, WINDOW_DAYS).averageReturnRating).toBe(4.5);
  });

  it("breaks loans down by category, busiest first, skipping removed tools", () => {
    const loans = [
      loan({ category: "garden" }),
      loan({ category: "camping" }),
      loan({ category: "camping" }),
      loan({ category: null }),
    ];

    expect(summarizeLoans(loans, TODAY, WINDOW_DAYS).loansByCategory).toEqual([
      { category: "camping", count: 2 },
      { category: "garden", count: 1 },
    ]);
  });

  it("lists every status in lifecycle order, including the empty ones", () => {
    const loans = [loan({ status: "approved" }), loan({ status: "approved" })];

    expect(summarizeLoans(loans, TODAY, WINDOW_DAYS).loansByStatus).toEqual([
      { status: "requested", count: 0 },
      { status: "approved", count: 2 },
      { status: "declined", count: 0 },
      { status: "returned", count: 0 },
      { status: "cancelled", count: 0 },
    ]);
  });
});
