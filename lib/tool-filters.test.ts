import { describe, expect, it } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import {
  EMPTY_TOOL_FILTERS,
  filterTools,
  getAvailabilityRange,
  type CatalogTool,
  type ToolFilters,
} from "./tool-filters";

function makeTool(overrides: Partial<CatalogTool>): CatalogTool {
  return {
    _id: "tool_1" as Id<"tools">,
    name: "Cordless drill",
    category: "power_tools",
    condition: "good",
    description: "18V with two batteries.",
    imageUrl: null,
    isAvailable: true,
    isOwnerTrusted: false,
    ...overrides,
  };
}

const DRILL = makeTool({ _id: "drill" as Id<"tools"> });
const TENT = makeTool({
  _id: "tent" as Id<"tools">,
  name: "Family tent",
  category: "camping",
  condition: "fair",
  description: "Sleeps four, waterproof.",
  imageUrl: null,
  isAvailable: false,
});
const TOOLS = [DRILL, TENT];

function withFilters(overrides: Partial<ToolFilters>): ToolFilters {
  return { ...EMPTY_TOOL_FILTERS, ...overrides };
}

describe("filterTools", () => {
  it("returns every tool when no filter is set", () => {
    expect(filterTools(TOOLS, EMPTY_TOOL_FILTERS)).toEqual(TOOLS);
  });

  it("matches the name case-insensitively", () => {
    expect(filterTools(TOOLS, withFilters({ name: "  TENT " }))).toEqual([TENT]);
  });

  it("filters by category", () => {
    expect(filterTools(TOOLS, withFilters({ category: "power_tools" }))).toEqual([DRILL]);
  });

  it("filters by condition", () => {
    expect(filterTools(TOOLS, withFilters({ condition: "fair" }))).toEqual([TENT]);
  });

  it("searches inside the description", () => {
    expect(filterTools(TOOLS, withFilters({ description: "batteries" }))).toEqual([DRILL]);
  });

  it("combines filters", () => {
    expect(filterTools(TOOLS, withFilters({ name: "drill", category: "camping" }))).toEqual([]);
  });

  it("hides unavailable tools once a date range is chosen", () => {
    expect(filterTools(TOOLS, withFilters({ from: "2026-12-01", to: "2026-12-03" }))).toEqual([
      DRILL,
    ]);
  });

  it("ignores an incomplete date range", () => {
    expect(filterTools(TOOLS, withFilters({ from: "2026-12-01" }))).toEqual(TOOLS);
  });
});

describe("getAvailabilityRange", () => {
  it("uses the chosen range when it is complete and valid", () => {
    expect(
      getAvailabilityRange(withFilters({ from: "2026-12-01", to: "2026-12-03" }), "2026-11-26"),
    ).toEqual({ from: "2026-12-01", to: "2026-12-03" });
  });

  it.each([
    { from: "", to: "" },
    { from: "2026-12-01", to: "" },
    { from: "2026-12-05", to: "2026-12-01" },
  ])("falls back to today for from=$from to=$to", ({ from, to }) => {
    expect(getAvailabilityRange(withFilters({ from, to }), "2026-11-26")).toEqual({
      from: "2026-11-26",
      to: "2026-11-26",
    });
  });
});
