import { describe, expect, it } from "vitest";
import { formatRelativeTime } from "./relative-time";

const NOW = Date.UTC(2026, 11, 2, 12, 0);
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("formatRelativeTime", () => {
  it.each([
    [NOW, "just now"],
    [NOW - 30 * SECOND, "just now"],
    [NOW - 5 * MINUTE, "5 minutes ago"],
    [NOW - 3 * HOUR, "3 hours ago"],
    [NOW - DAY, "yesterday"],
    [NOW - 2 * DAY, "2 days ago"],
    [NOW - 45 * DAY, "last month"],
    [NOW - 400 * DAY, "last year"],
    [NOW + 2 * HOUR, "in 2 hours"],
  ])("formats %d as %s", (timestamp, expected) => {
    expect(formatRelativeTime(timestamp, NOW)).toBe(expected);
  });
});
