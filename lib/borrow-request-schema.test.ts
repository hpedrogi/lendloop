import { describe, expect, it } from "vitest";
import { createBorrowRequestSchema } from "./borrow-request-schema";

const TODAY = "2026-11-26";

function firstIssue(input: { startDate: string; endDate: string }) {
  const result = createBorrowRequestSchema(TODAY).safeParse(input);
  return result.success ? null : result.error.issues[0];
}

describe("createBorrowRequestSchema", () => {
  it("accepts a range starting today", () => {
    expect(firstIssue({ startDate: TODAY, endDate: "2026-11-28" })).toBeNull();
  });

  it("requires both dates", () => {
    expect(firstIssue({ startDate: "", endDate: "2026-11-28" })?.path).toEqual(["startDate"]);
  });

  it("rejects an end date before the start date", () => {
    expect(firstIssue({ startDate: "2026-12-05", endDate: "2026-12-01" })?.path).toEqual([
      "endDate",
    ]);
  });

  it("rejects a start date in the past", () => {
    expect(firstIssue({ startDate: "2026-11-20", endDate: "2026-11-28" })?.path).toEqual([
      "startDate",
    ]);
  });
});
