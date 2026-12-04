import { describe, expect, it } from "vitest";
import {
  computeLoanProgress,
  computeTimeLeft,
  describeBorrowedLoanTiming,
  describeCountdown,
  describeStepStatus,
  getBorrowedLoanTiming,
  getLoanStanding,
  LIFECYCLE_STEP_LABELS,
  LOAN_STANDING_LABELS,
} from "./loan-lifecycle";

const START = "2026-12-02";
const END = "2026-12-06";

describe("getLoanStanding", () => {
  it.each([
    ["2026-12-03", "on_track"],
    ["2026-12-05", "due_soon"],
    ["2026-12-06", "due_soon"],
    ["2026-12-07", "overdue"],
  ] as const)("on %s the loan is %s", (today, standing) => {
    expect(getLoanStanding(END, today)).toBe(standing);
  });

  it("has a readable label for every standing", () => {
    expect(LOAN_STANDING_LABELS).toEqual({
      on_track: "On track",
      due_soon: "Due soon",
      overdue: "Overdue",
    });
  });
});

describe("computeLoanProgress", () => {
  it.each([
    ["2026-11-30", 0],
    [START, 0],
    ["2026-12-03", 0.25],
    ["2026-12-04", 0.5],
    [END, 1],
    ["2026-12-10", 1],
  ])("on %s is %s of the loan", (today, expected) => {
    expect(computeLoanProgress(START, END, today)).toBe(expected);
  });

  it("treats a one-day loan as complete on its day", () => {
    expect(computeLoanProgress(START, START, START)).toBe(1);
  });
});

describe("describeStepStatus", () => {
  it.each([
    [{ status: "sent", scheduledFor: null }, "Sent"],
    [{ status: "failed", scheduledFor: null }, "Failed"],
    [{ status: "skipped", scheduledFor: "2026-12-05" }, "Not sent"],
    [{ status: "pending", scheduledFor: "2026-12-05" }, "Scheduled"],
    [{ status: "pending", scheduledFor: null }, "Sending"],
  ] as const)("describes %o as %s", (step, expected) => {
    expect(describeStepStatus(step)).toBe(expected);
  });
});

describe("LIFECYCLE_STEP_LABELS", () => {
  it("names the five steps", () => {
    expect(Object.values(LIFECYCLE_STEP_LABELS)).toEqual([
      "Request received",
      "Request approved",
      "Loan started",
      "1 day left reminder",
      "Overdue reminder",
    ]);
  });
});

describe("getBorrowedLoanTiming", () => {
  it.each([
    ["2026-11-30", { kind: "upcoming", days: 2 }],
    ["2026-12-01", { kind: "upcoming", days: 1 }],
    ["2026-12-02", { kind: "active", days: 4 }],
    ["2026-12-05", { kind: "active", days: 1 }],
    ["2026-12-06", { kind: "active", days: 0 }],
    ["2026-12-07", { kind: "overdue", days: 1 }],
    ["2026-12-10", { kind: "overdue", days: 4 }],
  ] as const)("on %s is %o", (today, expected) => {
    expect(getBorrowedLoanTiming(START, END, today)).toEqual(expected);
  });
});

describe("describeBorrowedLoanTiming", () => {
  it.each([
    [{ kind: "upcoming", days: 2 }, "Starts in 2 days"],
    [{ kind: "upcoming", days: 1 }, "Starts tomorrow"],
    [{ kind: "active", days: 4 }, "4 days left"],
    [{ kind: "active", days: 1 }, "Due tomorrow"],
    [{ kind: "active", days: 0 }, "Due today"],
    [{ kind: "overdue", days: 1 }, "Overdue by 1 day"],
    [{ kind: "overdue", days: 4 }, "Overdue by 4 days"],
  ] as const)("describes %o as %s", (timing, expected) => {
    expect(describeBorrowedLoanTiming(timing)).toBe(expected);
  });
});

describe("computeTimeLeft", () => {
  it.each([
    ["2026-12-02", 1],
    ["2026-12-04", 0.6],
    ["2026-12-06", 0.2],
    ["2026-12-07", 0],
  ])("on %s leaves %s of the loan", (today, expected) => {
    expect(computeTimeLeft(START, END, today)).toBeCloseTo(expected);
  });

  it("is full before the loan starts", () => {
    expect(computeTimeLeft(START, END, "2026-11-30")).toBe(1);
  });
});

describe("describeCountdown", () => {
  it.each([
    [{ kind: "active", days: 4 }, "5 of 5 days remaining"],
    [{ kind: "active", days: 0 }, "Last day of 5"],
    [{ kind: "overdue", days: 1 }, "Time expired · 1 day overdue"],
    [{ kind: "overdue", days: 3 }, "Time expired · 3 days overdue"],
  ] as const)("describes %o as %s", (timing, expected) => {
    expect(describeCountdown(timing, 5)).toBe(expected);
  });
});
