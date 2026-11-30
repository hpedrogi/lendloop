import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import type { ToolCategory, ToolCondition } from "@/convex/lib/constants";
import { isValidDateRange } from "@/convex/lib/dates";

export type CatalogTool = FunctionReturnType<typeof api.tools.listCatalog>[number];

// Empty strings mean "no filter", matching the value of an untouched input.
export type ToolFilters = {
  name: string;
  category: ToolCategory | "";
  condition: ToolCondition | "";
  description: string;
  from: string;
  to: string;
};

export const EMPTY_TOOL_FILTERS: ToolFilters = {
  name: "",
  category: "",
  condition: "",
  description: "",
  from: "",
  to: "",
};

export function hasDateRange(filters: ToolFilters): boolean {
  return isValidDateRange(filters.from, filters.to);
}

// Availability is always computed for some range: the chosen one when it is
// complete, otherwise today, so the status badge is never stale.
export function getAvailabilityRange(
  filters: ToolFilters,
  today: string,
): { from: string; to: string } {
  return hasDateRange(filters)
    ? { from: filters.from, to: filters.to }
    : { from: today, to: today };
}

function includesText(value: string, query: string): boolean {
  const normalizedQuery = query.trim().toLowerCase();
  return normalizedQuery === "" || value.toLowerCase().includes(normalizedQuery);
}

export function filterTools(tools: CatalogTool[], filters: ToolFilters): CatalogTool[] {
  const requireAvailable = hasDateRange(filters);
  return tools.filter(
    (tool) =>
      includesText(tool.name, filters.name) &&
      includesText(tool.description, filters.description) &&
      (filters.category === "" || tool.category === filters.category) &&
      (filters.condition === "" || tool.condition === filters.condition) &&
      (!requireAvailable || tool.isAvailable),
  );
}
