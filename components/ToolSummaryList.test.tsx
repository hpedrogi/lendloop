import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ToolSummaryList } from "./ToolSummaryList";

describe("ToolSummaryList", () => {
  it("renders each tool with its human-readable category", () => {
    render(
      <ToolSummaryList
        tools={[
          { name: "Cordless drill", category: "power_tools", imageUrl: null },
          { name: "Camping stove", category: "camping", imageUrl: null },
        ]}
      />,
    );

    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Cordless drill");
    expect(items[0]).toHaveTextContent("Power tools");
    expect(items[1]).toHaveTextContent("Camping");
  });

  it("shows the cover photo of a tool that has one", () => {
    render(
      <ToolSummaryList
        tools={[
          {
            name: "Cordless drill",
            category: "power_tools",
            imageUrl: "https://deployment.test/api/storage/drill",
          },
        ]}
      />,
    );

    expect(screen.getByRole("img", { name: "Photo of Cordless drill" })).toBeInTheDocument();
  });

  it("shows a decorative placeholder for a tool without photos", () => {
    render(<ToolSummaryList tools={[{ name: "Rake", category: "garden", imageUrl: null }]} />);

    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("shows an empty state when there are no tools", () => {
    render(<ToolSummaryList tools={[]} />);

    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.getByText(/no tools listed yet/i)).toBeInTheDocument();
  });
});
