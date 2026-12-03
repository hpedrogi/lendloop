import { describe, expect, it } from "vitest";
import {
  addDays,
  countDaysInclusive,
  earliestBookableDate,
  isIsoDate,
  isoDateAtOffset,
  startOfDayAtOffset,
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

describe("addDays", () => {
  it.each([
    ["2026-12-02", 1, "2026-12-03"],
    ["2026-12-31", 1, "2027-01-01"],
    ["2026-03-01", -1, "2026-02-28"],
    ["2026-12-02", -29, "2026-11-03"],
    ["2026-12-02", 0, "2026-12-02"],
  ])("%s plus %i days is %s", (isoDate, days, expected) => {
    expect(addDays(isoDate, days)).toBe(expected);
  });
});

describe("countDaysInclusive", () => {
  it.each([
    ["2026-12-01", "2026-12-01", 1],
    ["2026-12-01", "2026-12-03", 3],
    ["2026-12-30", "2027-01-02", 4],
  ])("counts %s to %s as %d days", (startDate, endDate, expected) => {
    expect(countDaysInclusive(startDate, endDate)).toBe(expected);
  });
});

describe("isoDateAtOffset", () => {
  it("keeps a late-evening timestamp on the viewer's local day", () => {
    expect(isoDateAtOffset(Date.UTC(2026, 11, 3, 1, 0), 180)).toBe("2026-12-02");
  });

  it("moves an early-morning timestamp ahead for zones east of UTC", () => {
    expect(isoDateAtOffset(Date.UTC(2026, 11, 2, 22, 0), -120)).toBe("2026-12-03");
  });
});

describe("startOfDayAtOffset", () => {
  it("returns local midnight as a UTC timestamp", () => {
    expect(startOfDayAtOffset("2026-12-02", 180)).toBe(Date.UTC(2026, 11, 2, 3, 0));
  });
});
