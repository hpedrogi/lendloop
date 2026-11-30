import { describe, expect, it } from "vitest";
import { toLocalIsoDate } from "./local-date";

describe("toLocalIsoDate", () => {
  it("formats the user's local calendar day with zero padding", () => {
    expect(toLocalIsoDate(new Date(2026, 0, 5, 23, 30))).toBe("2026-01-05");
  });
});
