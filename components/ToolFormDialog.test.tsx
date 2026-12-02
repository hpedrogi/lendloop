import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useMutation } from "convex/react";
import { getFunctionName, type FunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import type { MyListing } from "./MyListings";
import { ToolFormDialog } from "./ToolFormDialog";

vi.mock("convex/react", () => ({ useMutation: vi.fn() }));

const LADDER: MyListing = {
  _id: "tool_ladder" as Id<"tools">,
  name: "Ladder",
  category: "hand_tools",
  condition: "fair",
  description: "Three meters.",
  isOwnerTrusted: false,
};
const createTool = vi.fn();
const updateTool = vi.fn();

function renderDialog(tool?: MyListing) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(<ToolFormDialog tool={tool} onClose={onClose} onSaved={onSaved} />);
  return { onClose, onSaved };
}

// Pasting instead of typing key by key keeps these tests well under the
// timeout when the whole suite runs in parallel; validation is the same.
async function fillText(label: string, text: string) {
  const field = screen.getByLabelText(label);
  await userEvent.clear(field);
  await userEvent.click(field);
  await userEvent.paste(text);
}

async function fillNewTool() {
  await fillText("Name", "Cordless drill");
  await userEvent.selectOptions(screen.getByLabelText("Category"), "Power tools");
  await userEvent.selectOptions(screen.getByLabelText("Condition"), "Good");
  await fillText("Description", "18V with two batteries.");
}

describe("ToolFormDialog", () => {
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
    createTool.mockReset();
    updateTool.mockReset();
    vi.mocked(useMutation).mockImplementation(((reference: FunctionReference<"mutation">) =>
      getFunctionName(reference) === "tools:createTool"
        ? createTool
        : updateTool) as unknown as typeof useMutation);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates a new listing from the filled form", async () => {
    createTool.mockResolvedValue("tool_new");
    const { onSaved } = renderDialog();

    expect(screen.getByRole("dialog", { name: "List a tool" })).toBeInTheDocument();
    await fillNewTool();
    await userEvent.click(screen.getByRole("button", { name: "List tool" }));

    expect(createTool).toHaveBeenCalledWith({
      name: "Cordless drill",
      category: "power_tools",
      condition: "good",
      description: "18V with two batteries.",
    });
    expect(onSaved).toHaveBeenCalledWith("Cordless drill");
  });

  it("opens pre-filled when editing and saves the changes", async () => {
    updateTool.mockResolvedValue(null);
    const { onSaved } = renderDialog(LADDER);

    expect(screen.getByRole("dialog", { name: "Edit Ladder" })).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Ladder");
    await fillText("Name", "Tall ladder");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(updateTool).toHaveBeenCalledWith({
      toolId: LADDER._id,
      name: "Tall ladder",
      category: "hand_tools",
      condition: "fair",
      description: "Three meters.",
    });
    expect(onSaved).toHaveBeenCalledWith("Tall ladder");
  });

  it("shows field errors and does not call the server for an incomplete form", async () => {
    renderDialog();

    await userEvent.click(screen.getByRole("button", { name: "List tool" }));

    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription(/enter a name/i);
    expect(screen.getByLabelText("Category")).toHaveAccessibleDescription(/choose a category/i);
    expect(createTool).not.toHaveBeenCalled();
  });

  it("shows a friendly message when the server rejects the listing", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    updateTool.mockRejectedValue(new ConvexError({ code: "FORBIDDEN" }));
    const { onSaved } = renderDialog(LADDER);

    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/don't have permission/i);
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("closes without saving on Cancel", async () => {
    const { onClose } = renderDialog(LADDER);

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onClose).toHaveBeenCalled();
    expect(updateTool).not.toHaveBeenCalled();
  });
});
