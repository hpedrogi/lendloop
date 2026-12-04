import { describe, expect, it } from "vitest";
import {
  currentOverdueReminderDate,
  dueSoonReminderDate,
  isReminderDateFor,
  loanStartedReminderDate,
  nextOverdueReminderDate,
} from "./reminders";

const START_DATE = "2026-12-04";
const END_DATE = "2026-12-10";
const LOAN = { startDate: START_DATE, endDate: END_DATE };

describe("loanStartedReminderDate", () => {
  it("is the day the loan starts", () => {
    expect(loanStartedReminderDate(START_DATE)).toBe(START_DATE);
  });
});

describe("dueSoonReminderDate", () => {
  it("is the day before the loan ends", () => {
    expect(dueSoonReminderDate(END_DATE)).toBe("2026-12-09");
  });
});

describe("currentOverdueReminderDate", () => {
  it.each(["2026-12-09", "2026-12-10", "2026-12-11"])(
    "is null while the loan is less than two days late (%s)",
    (today) => {
      expect(currentOverdueReminderDate(END_DATE, today)).toBeNull();
    },
  );

  it.each([
    ["2026-12-12", "2026-12-12"],
    ["2026-12-13", "2026-12-12"],
    ["2026-12-14", "2026-12-14"],
    ["2026-12-15", "2026-12-14"],
    ["2026-12-20", "2026-12-20"],
  ])("on %s is the latest reminder day, %s", (today, expected) => {
    expect(currentOverdueReminderDate(END_DATE, today)).toBe(expected);
  });
});

describe("nextOverdueReminderDate", () => {
  it("is the first reminder day while the loan is not late enough yet", () => {
    expect(nextOverdueReminderDate(END_DATE, "2026-12-08")).toBe("2026-12-12");
  });

  it.each([
    ["2026-12-12", "2026-12-14"],
    ["2026-12-13", "2026-12-14"],
  ])("on %s is two days after the current reminder, %s", (today, expected) => {
    expect(nextOverdueReminderDate(END_DATE, today)).toBe(expected);
  });
});

describe("isReminderDateFor", () => {
  it("accepts the start date for a loan-started reminder", () => {
    expect(isReminderDateFor("loan_started_reminder", START_DATE, LOAN)).toBe(true);
  });

  it.each(["2026-12-03", "2026-12-05", END_DATE, "not-a-date"])(
    "rejects any other day for a loan-started reminder (%s)",
    (day) => {
      expect(isReminderDateFor("loan_started_reminder", day, LOAN)).toBe(false);
    },
  );

  it("accepts the day before the end date for a due-soon reminder", () => {
    expect(isReminderDateFor("due_soon_reminder", "2026-12-09", LOAN)).toBe(true);
  });

  it.each(["2026-12-10", "2026-12-08"])(
    "rejects any other day for a due-soon reminder (%s)",
    (day) => {
      expect(isReminderDateFor("due_soon_reminder", day, LOAN)).toBe(false);
    },
  );

  it.each(["2026-12-12", "2026-12-14", "2026-12-30"])(
    "accepts an overdue reminder day on the two-day cadence (%s)",
    (day) => {
      expect(isReminderDateFor("overdue_reminder", day, LOAN)).toBe(true);
    },
  );

  it.each(["2026-12-10", "2026-12-11", "2026-12-13", "2026-12-08"])(
    "rejects an overdue reminder day off the cadence (%s)",
    (day) => {
      expect(isReminderDateFor("overdue_reminder", day, LOAN)).toBe(false);
    },
  );
});
