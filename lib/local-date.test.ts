import { describe, expect, it } from "vitest";
import {
  formatLocalIsoDate,
  formatTimestampDate,
  fromLocalIsoDate,
  toLocalIsoDate,
} from "./local-date";

describe("toLocalIsoDate", () => {
  it("formats the user's local calendar day with zero padding", () => {
    expect(toLocalIsoDate(new Date(2026, 0, 5, 23, 30))).toBe("2026-01-05");
  });
});

describe("fromLocalIsoDate", () => {
  it("returns local midnight of that calendar day", () => {
    expect(fromLocalIsoDate("2026-01-05")).toEqual(new Date(2026, 0, 5));
  });

  it("round-trips with toLocalIsoDate", () => {
    expect(toLocalIsoDate(fromLocalIsoDate("2026-12-31"))).toBe("2026-12-31");
  });
});

describe("formatLocalIsoDate", () => {
  it("formats the same calendar day the ISO date names", () => {
    expect(formatLocalIsoDate("2026-12-01")).toBe(
      new Date(2026, 11, 1).toLocaleDateString(undefined, { dateStyle: "medium" }),
    );
  });
});

describe("formatTimestampDate", () => {
  it("formats the local calendar day of a moment in time", () => {
    const moment = new Date(2026, 10, 30, 22, 15).getTime();

    expect(formatTimestampDate(moment)).toBe(formatLocalIsoDate("2026-11-30"));
  });
});
