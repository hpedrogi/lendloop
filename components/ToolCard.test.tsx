import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import type { CatalogTool } from "@/lib/tool-filters";
import { ToolCard } from "./ToolCard";

const TOOL: CatalogTool = {
  _id: "tool_1" as Id<"tools">,
  name: "Cordless drill",
  category: "power_tools",
  condition: "good",
  description: "18V with two batteries.",
  imageUrl: "https://deployment.test/api/storage/drill",
  isAvailable: true,
  isOwnerTrusted: false,
};

describe("ToolCard", () => {
  it("shows the name, category, condition and description", () => {
    render(<ToolCard tool={TOOL} onRequest={vi.fn()} />);

    expect(screen.getByRole("heading", { name: "Cordless drill" })).toBeInTheDocument();
    expect(screen.getByText("Power tools")).toBeInTheDocument();
    expect(screen.getByText("Good")).toBeInTheDocument();
    expect(screen.getByText("18V with two batteries.")).toBeInTheDocument();
  });

  it("shows the cover photo", () => {
    render(<ToolCard tool={TOOL} onRequest={vi.fn()} />);

    expect(screen.getByRole("img", { name: "Photo of Cordless drill" })).toBeInTheDocument();
  });

  it("shows a decorative placeholder when the tool has no photos", () => {
    render(<ToolCard tool={{ ...TOOL, imageUrl: null }} onRequest={vi.fn()} />);

    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("shows the Trusted Lender badge only on tools of trusted owners", () => {
    const { rerender } = render(<ToolCard tool={TOOL} onRequest={vi.fn()} />);
    expect(screen.queryByText("Trusted Lender")).not.toBeInTheDocument();

    rerender(<ToolCard tool={{ ...TOOL, isOwnerTrusted: true }} onRequest={vi.fn()} />);
    expect(screen.getByText("Trusted Lender")).toBeInTheDocument();
  });

  it("keeps the Trusted Lender label reachable by keyboard and screen readers", () => {
    render(<ToolCard tool={{ ...TOOL, isOwnerTrusted: true }} onRequest={vi.fn()} />);

    // The label is only faded out visually, so assistive tech still reads it.
    const badge = screen.getByText("Trusted Lender").parentElement;
    expect(badge).toHaveAttribute("tabindex", "0");
  });

  it.each([
    { isAvailable: true, label: "Available" },
    { isAvailable: false, label: "Booked" },
  ])("shows the $label status", ({ isAvailable, label }) => {
    render(<ToolCard tool={{ ...TOOL, isAvailable }} onRequest={vi.fn()} />);

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("asks to borrow the tool when the request button is pressed", async () => {
    const onRequest = vi.fn();
    render(<ToolCard tool={TOOL} onRequest={onRequest} />);

    await userEvent.click(screen.getByRole("button", { name: "Request to borrow Cordless drill" }));

    expect(onRequest).toHaveBeenCalledWith(TOOL);
  });
});
