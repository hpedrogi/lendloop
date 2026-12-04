import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useMutation } from "convex/react";
import { getFunctionName, type FunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import type { MyListing } from "./MyListings";
import { RemoveToolDialog } from "./RemoveToolDialog";

vi.mock("convex/react", () => ({ useMutation: vi.fn() }));

const LADDER: MyListing = {
  _id: "tool_ladder" as Id<"tools">,
  name: "Ladder",
  category: "hand_tools",
  condition: "fair",
  description: "Three meters.",
  images: [],
  isOwnerTrusted: false,
};
const removeTool = vi.fn();

function renderDialog({ asAdmin = false } = {}) {
  const onClose = vi.fn();
  const onRemoved = vi.fn();
  render(
    <RemoveToolDialog tool={LADDER} asAdmin={asAdmin} onClose={onClose} onRemoved={onRemoved} />,
  );
  return { onClose, onRemoved };
}

describe("RemoveToolDialog", () => {
  beforeAll(() => {
    // jsdom has no <dialog> modal support yet.
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event("close"));
    };
  });

  beforeEach(() => {
    removeTool.mockReset();
    vi.mocked(useMutation).mockReturnValue(removeTool as unknown as ReturnType<typeof useMutation>);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("asks for confirmation and warns that pending requests are cancelled", () => {
    renderDialog();

    expect(screen.getByRole("dialog", { name: "Remove Ladder?" })).toBeInTheDocument();
    expect(screen.getByText(/pending requests .* cancelled/i)).toBeInTheDocument();
    expect(removeTool).not.toHaveBeenCalled();
  });

  it("removes the listing once confirmed", async () => {
    removeTool.mockResolvedValue(null);
    const { onRemoved } = renderDialog();

    await userEvent.click(screen.getByRole("button", { name: "Remove listing" }));

    expect(removeTool).toHaveBeenCalledWith({ toolId: LADDER._id });
    expect(onRemoved).toHaveBeenCalledWith("Ladder");
  });

  it("explains why a tool that is out on loan cannot be removed", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    removeTool.mockRejectedValue(new ConvexError({ code: "TOOL_ON_LOAN" }));
    const { onRemoved } = renderDialog();

    await userEvent.click(screen.getByRole("button", { name: "Remove listing" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/returned/i);
    expect(onRemoved).not.toHaveBeenCalled();
  });

  it("keeps the listing on Cancel", async () => {
    const { onClose } = renderDialog();

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onClose).toHaveBeenCalled();
    expect(removeTool).not.toHaveBeenCalled();
  });

  it("removes through the admin mutation when an admin moderates", async () => {
    const removeAnyTool = vi.fn().mockResolvedValue(null);
    vi.mocked(useMutation).mockImplementation(((reference: FunctionReference<"mutation">) =>
      getFunctionName(reference) === "admin:removeAnyTool"
        ? removeAnyTool
        : removeTool) as unknown as typeof useMutation);
    const { onRemoved } = renderDialog({ asAdmin: true });

    expect(screen.getByText(/owner and neighbors will no longer see/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove listing" }));

    expect(removeAnyTool).toHaveBeenCalledWith({ toolId: LADDER._id });
    expect(removeTool).not.toHaveBeenCalled();
    expect(onRemoved).toHaveBeenCalledWith("Ladder");
  });
});
