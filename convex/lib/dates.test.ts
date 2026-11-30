import { describe, expect, it } from "vitest";
import {
  earliestBookableDate,
  isIsoDate,
  isValidDateRange,
  rangesOverlap,
  toIsoDate,
} from "./dates";

describe("isIsoDate", () => {
  it.each(["2026-11-26", "2028-02-29", "2026-01-01"])("accepts %s", (value) => {
    expect(isIsoDate(value)).toBe(true);
  });

  it.each(["2026-02-30", "2026-13-01", "26-11-26", "2026-11-26T00:00:00Z", "", "tomorrow"])(
    "rejects %s",
    (value) => {
      expect(isIsoDate(value)).toBe(false);
    },
  );
});

describe("isValidDateRange", () => {
  it("accepts a single-day range", () => {
    expect(isValidDateRange("2026-12-01", "2026-12-01")).toBe(true);
  });

  it("rejects an end date before the start date", () => {
    expect(isValidDateRange("2026-12-05", "2026-12-01")).toBe(false);
  });

  it("rejects malformed dates", () => {
    expect(isValidDateRange("2026-12-01", "2026-12-32")).toBe(false);
  });
});

describe("rangesOverlap", () => {
  const booked = { startDate: "2026-12-10", endDate: "2026-12-12" };

  it("treats ranges sharing a single day as overlapping", () => {
    expect(rangesOverlap(booked, { startDate: "2026-12-12", endDate: "2026-12-15" })).toBe(true);
  });

  it("detects a range fully inside another", () => {
    expect(rangesOverlap(booked, { startDate: "2026-12-11", endDate: "2026-12-11" })).toBe(true);
  });

  it("does not flag adjacent ranges", () => {
    expect(rangesOverlap(booked, { startDate: "2026-12-13", endDate: "2026-12-14" })).toBe(false);
  });
});

describe("toIsoDate", () => {
  it("formats a timestamp as a UTC calendar day", () => {
    expect(toIsoDate(Date.UTC(2026, 10, 26, 23, 59))).toBe("2026-11-26");
  });
});

describe("earliestBookableDate", () => {
  it("still allows yesterday's UTC date while it is today somewhere on Earth", () => {
    expect(earliestBookableDate(Date.UTC(2026, 10, 27, 2, 0))).toBe("2026-11-26");
  });

  it("moves on once no time zone is still on the previous day", () => {
    expect(earliestBookableDate(Date.UTC(2026, 10, 27, 13, 0))).toBe("2026-11-27");
  });
});
