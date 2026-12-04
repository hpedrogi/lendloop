import { describe, expect, it } from "vitest";
import { NOTIFICATION_TYPES } from "@/convex/lib/constants";
import { describeNotification, formatUnreadBadge, getNotificationHref } from "./notifications";

describe("getNotificationHref", () => {
  it("sends lenders to their incoming requests", () => {
    expect(getNotificationHref("request_received")).toBe("/incoming");
  });

  it.each([
    "request_approved",
    "request_declined",
    "loan_returned",
    "request_cancelled",
    "loan_started_reminder",
    "due_soon_reminder",
    "overdue_reminder",
  ] as const)("sends the borrower to their requests for %s", (type) => {
    expect(getNotificationHref(type)).toBe("/requests");
  });
});

describe("describeNotification", () => {
  it.each([
    ["request_received", "New request to borrow your Drill"],
    ["request_approved", "Your request for Drill was approved"],
    ["request_declined", "Your request for Drill was declined"],
    ["loan_returned", "Drill was marked as returned"],
    ["request_cancelled", "Your request for Drill was cancelled because the listing was removed"],
    ["loan_started_reminder", "Your loan of Drill has started"],
    ["due_soon_reminder", "Reminder: Drill is due back soon"],
    ["overdue_reminder", "Drill is overdue. Please return it to its owner"],
  ] as const)("describes %s", (type, text) => {
    expect(describeNotification(type, "Drill")).toBe(text);
  });

  it("falls back to a generic name when the tool is gone", () => {
    for (const type of NOTIFICATION_TYPES) {
      expect(describeNotification(type, "")).toContain("a tool");
    }
  });
});

describe("formatUnreadBadge", () => {
  it("shows the exact count up to the cap", () => {
    expect(formatUnreadBadge(3, false)).toBe("3");
  });

  it("adds a plus when there are more unread than counted", () => {
    expect(formatUnreadBadge(9, true)).toBe("9+");
  });
});
