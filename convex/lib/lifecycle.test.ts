import { describe, expect, it } from "vitest";
import { buildLoanLifecycle, type RecordedReminder } from "./lifecycle";

const START_DATE = "2026-12-04";
const END_DATE = "2026-12-10";
const SENT_AT = Date.UTC(2026, 11, 1, 9);

const none = {
  requestNotice: null,
  approvalNotice: null,
  loanStartedReminder: null,
  dueSoonReminder: null,
  latestOverdueReminder: null,
};

function stepOf(lifecycle: ReturnType<typeof buildLoanLifecycle>, step: string) {
  const found = lifecycle.find((entry) => entry.step === step);
  if (found === undefined) {
    throw new Error(`missing step ${step}`);
  }
  return found;
}

describe("buildLoanLifecycle", () => {
  it("lists the five steps in the order they happen", () => {
    const lifecycle = buildLoanLifecycle({
      startDate: START_DATE,
      endDate: END_DATE,
      today: "2026-12-05",
      ...none,
    });

    expect(lifecycle.map((entry) => entry.step)).toEqual([
      "request_received",
      "request_approved",
      "loan_started",
      "due_soon_reminder",
      "overdue_reminder",
    ]);
  });

  it("shows notices as sent or failed with the time they were recorded", () => {
    const lifecycle = buildLoanLifecycle({
      startDate: START_DATE,
      endDate: END_DATE,
      today: "2026-12-05",
      ...none,
      requestNotice: { status: "sent", at: SENT_AT },
      approvalNotice: { status: "failed", at: SENT_AT + 1 },
    });

    expect(stepOf(lifecycle, "request_received")).toEqual({
      step: "request_received",
      status: "sent",
      at: SENT_AT,
      scheduledFor: null,
    });
    expect(stepOf(lifecycle, "request_approved")).toMatchObject({
      status: "failed",
      at: SENT_AT + 1,
    });
  });

  it("shows a notice without a record as pending, since its delivery may still be retrying", () => {
    const lifecycle = buildLoanLifecycle({
      startDate: START_DATE,
      endDate: END_DATE,
      today: "2026-12-05",
      ...none,
    });

    expect(stepOf(lifecycle, "request_approved")).toEqual({
      step: "request_approved",
      status: "pending",
      at: null,
      scheduledFor: null,
    });
  });

  it("schedules the loan-started reminder for the start date", () => {
    const lifecycle = buildLoanLifecycle({
      startDate: START_DATE,
      endDate: END_DATE,
      today: "2026-12-01",
      ...none,
    });

    expect(stepOf(lifecycle, "loan_started")).toEqual({
      step: "loan_started",
      status: "pending",
      at: null,
      scheduledFor: START_DATE,
    });
  });

  it("schedules a loan-started reminder approved after the start date for the next run", () => {
    const lifecycle = buildLoanLifecycle({
      startDate: START_DATE,
      endDate: END_DATE,
      today: "2026-12-06",
      ...none,
    });

    expect(stepOf(lifecycle, "loan_started")).toMatchObject({
      status: "pending",
      scheduledFor: "2026-12-06",
    });
  });

  it.each(["sent", "failed"] as const)(
    "shows the loan-started reminder as %s once recorded",
    (status) => {
      const lifecycle = buildLoanLifecycle({
        startDate: START_DATE,
        endDate: END_DATE,
        today: "2026-12-04",
        ...none,
        loanStartedReminder: { status, at: SENT_AT },
      });

      expect(stepOf(lifecycle, "loan_started")).toEqual({
        step: "loan_started",
        status,
        at: SENT_AT,
        scheduledFor: START_DATE,
      });
    },
  );

  it("marks the loan-started reminder as skipped once the loan ended without a record", () => {
    const lifecycle = buildLoanLifecycle({
      startDate: START_DATE,
      endDate: END_DATE,
      today: "2026-12-11",
      ...none,
    });

    expect(stepOf(lifecycle, "loan_started")).toMatchObject({
      status: "skipped",
      scheduledFor: START_DATE,
    });
  });

  it("schedules the due-soon reminder for the day before the end date", () => {
    const lifecycle = buildLoanLifecycle({
      startDate: START_DATE,
      endDate: END_DATE,
      today: "2026-12-05",
      ...none,
    });

    expect(stepOf(lifecycle, "due_soon_reminder")).toMatchObject({
      status: "pending",
      scheduledFor: "2026-12-09",
    });
  });

  it("shows the due-soon reminder as sent once recorded", () => {
    const lifecycle = buildLoanLifecycle({
      startDate: START_DATE,
      endDate: END_DATE,
      today: "2026-12-09",
      ...none,
      dueSoonReminder: { status: "sent", at: SENT_AT },
    });

    expect(stepOf(lifecycle, "due_soon_reminder")).toMatchObject({ status: "sent", at: SENT_AT });
  });

  it("marks the due-soon reminder as skipped once its window closed without a record", () => {
    const lifecycle = buildLoanLifecycle({
      startDate: START_DATE,
      endDate: END_DATE,
      today: "2026-12-11",
      ...none,
    });

    expect(stepOf(lifecycle, "due_soon_reminder")).toMatchObject({
      status: "skipped",
      scheduledFor: "2026-12-09",
    });
  });

  it("schedules the first overdue reminder two days after the end date", () => {
    const lifecycle = buildLoanLifecycle({
      startDate: START_DATE,
      endDate: END_DATE,
      today: "2026-12-05",
      ...none,
    });

    expect(stepOf(lifecycle, "overdue_reminder")).toEqual({
      step: "overdue_reminder",
      status: "pending",
      at: null,
      scheduledFor: "2026-12-12",
    });
  });

  it("shows a sent overdue reminder with the day of the next one", () => {
    const reminder: RecordedReminder = { status: "sent", at: SENT_AT, reminderDate: "2026-12-12" };

    const lifecycle = buildLoanLifecycle({
      startDate: START_DATE,
      endDate: END_DATE,
      today: "2026-12-13",
      ...none,
      latestOverdueReminder: reminder,
    });

    expect(stepOf(lifecycle, "overdue_reminder")).toEqual({
      step: "overdue_reminder",
      status: "sent",
      at: SENT_AT,
      scheduledFor: "2026-12-14",
    });
  });

  it("shows a failed overdue reminder as due again on the same day, since n8n retries it", () => {
    const lifecycle = buildLoanLifecycle({
      startDate: START_DATE,
      endDate: END_DATE,
      today: "2026-12-12",
      ...none,
      latestOverdueReminder: { status: "failed", at: SENT_AT, reminderDate: "2026-12-12" },
    });

    expect(stepOf(lifecycle, "overdue_reminder")).toMatchObject({
      status: "failed",
      scheduledFor: "2026-12-12",
    });
  });

  it("goes back to pending when the next overdue reminder is due and not sent yet", () => {
    const lifecycle = buildLoanLifecycle({
      startDate: START_DATE,
      endDate: END_DATE,
      today: "2026-12-14",
      ...none,
      latestOverdueReminder: { status: "sent", at: SENT_AT, reminderDate: "2026-12-12" },
    });

    expect(stepOf(lifecycle, "overdue_reminder")).toEqual({
      step: "overdue_reminder",
      status: "pending",
      at: null,
      scheduledFor: "2026-12-14",
    });
  });
});
