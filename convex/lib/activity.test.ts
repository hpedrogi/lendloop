import { describe, expect, it } from "vitest";
import { parseNotifiedStatus } from "./activity";

describe("parseNotifiedStatus", () => {
  it.each([
    ["request_notification:loan123:approved", "approved"],
    ["request_notification:loan123:requested", "requested"],
  ])("reads the notified status from %s", (key, expected) => {
    expect(parseNotifiedStatus(key)).toBe(expected);
  });

  it.each([
    ["a reminder key", "overdue_reminder:loan123:2026-12-02"],
    ["an unknown status", "request_notification:loan123:bogus"],
    ["a malformed key", "request_notification:approved"],
    ["an empty key", ""],
  ])("returns null for %s", (_label, key) => {
    expect(parseNotifiedStatus(key)).toBeNull();
  });
});
