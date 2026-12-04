import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ToolCatalog } from "./ToolCatalog";
import type { ToolSummary } from "./ToolSummaryList";

const TOOLS: ToolSummary[] = [
  { name: "Cordless drill", category: "power_tools", imageUrl: null },
  { name: "Circular saw", category: "power_tools", imageUrl: null },
  { name: "Camping stove", category: "camping", imageUrl: null },
];

function getFilterGroup() {
  return screen.getByRole("group", { name: /filter by category/i });
}

describe("ToolCatalog", () => {
  it("shows every tool and an All filter with the total count by default", () => {
    render(<ToolCatalog tools={TOOLS} />);

    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(within(getFilterGroup()).getByRole("button", { name: "All tools (3)" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("offers one filter per category present, with its count", () => {
    render(<ToolCatalog tools={TOOLS} />);

    const group = getFilterGroup();
    expect(within(group).getByRole("button", { name: "Power tools (2)" })).toBeInTheDocument();
    expect(within(group).getByRole("button", { name: "Camping (1)" })).toBeInTheDocument();
    expect(within(group).queryByRole("button", { name: /garden/i })).not.toBeInTheDocument();
  });

  it("narrows the list to the selected category", async () => {
    render(<ToolCatalog tools={TOOLS} />);

    await userEvent.click(screen.getByRole("button", { name: "Camping (1)" }));

    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("Camping stove");
    expect(screen.getByRole("button", { name: "Camping (1)" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "All tools (3)" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("goes back to every tool when All is selected again", async () => {
    render(<ToolCatalog tools={TOOLS} />);

    await userEvent.click(screen.getByRole("button", { name: "Camping (1)" }));
    await userEvent.click(screen.getByRole("button", { name: "All tools (3)" }));

    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it("hides the filters and shows the empty state when there are no tools", () => {
    render(<ToolCatalog tools={[]} />);

    expect(screen.queryByRole("group", { name: /filter by category/i })).not.toBeInTheDocument();
    expect(screen.getByText(/no tools listed yet/i)).toBeInTheDocument();
  });
});
