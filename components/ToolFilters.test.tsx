import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { EMPTY_TOOL_FILTERS, type ToolFilters as Filters } from "@/lib/tool-filters";
import { ToolFilters } from "./ToolFilters";

function renderFilters(filters: Filters = EMPTY_TOOL_FILTERS) {
  const onChange = vi.fn();
  const onReset = vi.fn();
  render(<ToolFilters filters={filters} onChange={onChange} onReset={onReset} />);
  return { onChange, onReset };
}

describe("ToolFilters", () => {
  it("renders a labelled control for every filter", () => {
    renderFilters();

    for (const label of ["Name", "Category", "Condition", "Description", "From", "To"]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
  });

  it("reports a name change", async () => {
    const { onChange } = renderFilters();

    await userEvent.type(screen.getByLabelText("Name"), "d");

    expect(onChange).toHaveBeenLastCalledWith({ ...EMPTY_TOOL_FILTERS, name: "d" });
  });

  it("reports a category change", async () => {
    const { onChange } = renderFilters();

    await userEvent.selectOptions(screen.getByLabelText("Category"), "garden");

    expect(onChange).toHaveBeenLastCalledWith({ ...EMPTY_TOOL_FILTERS, category: "garden" });
  });

  it("reports a condition change", async () => {
    const { onChange } = renderFilters();

    await userEvent.selectOptions(screen.getByLabelText("Condition"), "worn");

    expect(onChange).toHaveBeenLastCalledWith({ ...EMPTY_TOOL_FILTERS, condition: "worn" });
  });

  it("warns when the end date is before the start date", () => {
    renderFilters({ ...EMPTY_TOOL_FILTERS, from: "2026-12-05", to: "2026-12-01" });

    expect(screen.getByLabelText("To")).toHaveAccessibleDescription(
      "The end date must be on or after the start date.",
    );
  });

  it("clears every filter", async () => {
    const { onReset } = renderFilters({ ...EMPTY_TOOL_FILTERS, name: "drill" });

    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));

    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
