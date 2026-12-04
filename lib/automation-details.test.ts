import { describe, expect, it } from "vitest";
import { describeFailure, describeMessage, describeTrigger } from "./automation-details";

describe("describeMessage", () => {
  it("names a notification after the status change it announced", () => {
    expect(describeMessage({ type: "request_notification", notifiedStatus: "approved" })).toBe(
      "Approval notice",
    );
  });

  it("falls back to the type label for reminders and unknown statuses", () => {
    expect(describeMessage({ type: "overdue_reminder", notifiedStatus: null })).toBe(
      "Overdue reminder",
    );
    expect(describeMessage({ type: "request_notification", notifiedStatus: null })).toBe(
      "Request notification",
    );
  });
});

describe("describeTrigger", () => {
  it("names the user action behind a notification", () => {
    expect(describeTrigger({ type: "request_notification", notifiedStatus: "requested" })).toBe(
      "Borrow request created",
    );
  });

  it("names the daily run and its rule for reminders", () => {
    expect(describeTrigger({ type: "due_soon_reminder", notifiedStatus: null })).toBe(
      "Daily run · the loan ends tomorrow",
    );
  });
});

describe("describeFailure", () => {
  it("shows the HTTP status when there is one", () => {
    expect(
      describeFailure({ attempt: 2, reason: "http_error", httpStatus: 503, willRetry: true }),
    ).toBe("Attempt 2 · HTTP 503 · will retry");
  });

  it("shows the reason otherwise", () => {
    expect(
      describeFailure({ attempt: 1, reason: "network_error", httpStatus: null, willRetry: false }),
    ).toBe("Attempt 1 · Network error · not retried");
  });
});
