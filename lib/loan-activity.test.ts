import { describe, expect, it } from "vitest";
import { describeActivity, summarizeActivity } from "./loan-activity";

describe("describeActivity", () => {
  it.each([
    ["requested", "Request notice sent"],
    ["approved", "Approval notice sent"],
    ["declined", "Decline notice sent"],
    ["returned", "Return confirmation sent"],
    ["cancelled", "Cancellation notice sent"],
  ] as const)("names the %s notification", (notifiedStatus, expected) => {
    expect(describeActivity({ type: "request_notification", status: "sent", notifiedStatus })).toBe(
      expected,
    );
  });

  it("names a notification whose status is unknown generically", () => {
    expect(
      describeActivity({ type: "request_notification", status: "sent", notifiedStatus: null }),
    ).toBe("Notification sent");
  });

  it("says when a reminder failed", () => {
    expect(
      describeActivity({ type: "overdue_reminder", status: "failed", notifiedStatus: null }),
    ).toBe("Overdue reminder failed");
  });

  it("names a due-soon reminder", () => {
    expect(
      describeActivity({ type: "due_soon_reminder", status: "sent", notifiedStatus: null }),
    ).toBe("Due-soon reminder sent");
  });

  it("names a loan-started reminder", () => {
    expect(
      describeActivity({ type: "loan_started_reminder", status: "sent", notifiedStatus: null }),
    ).toBe("Loan start reminder sent");
  });
});

describe("summarizeActivity", () => {
  it.each([
    ["request_notification", "sent", "Notified"],
    ["request_notification", "failed", "Notification failed"],
    ["overdue_reminder", "sent", "Reminder sent"],
    ["due_soon_reminder", "failed", "Reminder failed"],
  ] as const)("summarizes a %s that was %s", (type, status, expected) => {
    expect(summarizeActivity({ type, status })).toBe(expected);
  });
});
