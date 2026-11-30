import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ToolSummaryList } from "./ToolSummaryList";

describe("ToolSummaryList", () => {
  it("renders each tool with its human-readable category", () => {
    render(
      <ToolSummaryList
        tools={[
          { name: "Cordless drill", category: "power_tools" },
          { name: "Camping stove", category: "camping" },
        ]}
      />,
    );

    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Cordless drill");
    expect(items[0]).toHaveTextContent("Power tools");
    expect(items[1]).toHaveTextContent("Camping");
  });

  it("shows an empty state when there are no tools", () => {
    render(<ToolSummaryList tools={[]} />);

    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.getByText(/no tools listed yet/i)).toBeInTheDocument();
  });
});
