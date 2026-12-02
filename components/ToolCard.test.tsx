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
  isAvailable: true,
  isOwnTool: false,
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

  it("shows the Trusted Lender badge only on tools of trusted owners", () => {
    const { rerender } = render(<ToolCard tool={TOOL} onRequest={vi.fn()} />);
    expect(screen.queryByText("Trusted Lender")).not.toBeInTheDocument();

    rerender(<ToolCard tool={{ ...TOOL, isOwnerTrusted: true }} onRequest={vi.fn()} />);
    expect(screen.getByText("Trusted Lender")).toBeInTheDocument();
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

  it("does not offer to borrow your own listing", () => {
    render(<ToolCard tool={{ ...TOOL, isOwnTool: true }} onRequest={vi.fn()} />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText("Your listing")).toBeInTheDocument();
  });
});
