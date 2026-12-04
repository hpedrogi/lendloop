import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useMutation } from "convex/react";
import { getFunctionName, type FunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import { prepareToolImage, uploadToolImage } from "@/lib/tool-image";
import type { MyListing } from "./MyListings";
import { ToolFormDialog } from "./ToolFormDialog";

vi.mock("convex/react", () => ({ useMutation: vi.fn() }));
vi.mock("@/lib/tool-image", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tool-image")>()),
  prepareToolImage: vi.fn(),
  uploadToolImage: vi.fn(),
}));

const LADDER: MyListing = {
  _id: "tool_ladder" as Id<"tools">,
  name: "Ladder",
  category: "hand_tools",
  condition: "fair",
  description: "Three meters.",
  images: [
    { storageId: "storage_ladder" as Id<"_storage">, url: "https://deployment.test/ladder" },
  ],
  isOwnerTrusted: false,
};
const createTool = vi.fn();
const updateTool = vi.fn();
const generateImageUploadUrl = vi.fn();
const MUTATIONS: Record<string, ReturnType<typeof vi.fn>> = {
  "tools:createTool": createTool,
  "tools:updateTool": updateTool,
  "tools:generateImageUploadUrl": generateImageUploadUrl,
};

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

async function addPhotos(...names: string[]) {
  await userEvent.upload(
    screen.getByLabelText("Photos"),
    names.map((name) => new File(["bytes"], name, { type: "image/jpeg" })),
  );
  await screen.findByRole("img", {
    name: `Photo ${names.length}${names.length === 1 ? " (cover)" : ""}`,
  });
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
    generateImageUploadUrl.mockReset().mockResolvedValue("https://upload.test/url");
    vi.mocked(useMutation).mockImplementation(
      ((reference: FunctionReference<"mutation">) =>
        MUTATIONS[getFunctionName(reference)]) as unknown as typeof useMutation,
    );
    vi.mocked(prepareToolImage).mockImplementation(
      async (file) => new Blob([file.name], { type: "image/jpeg" }),
    );
    let uploaded = 0;
    vi.mocked(uploadToolImage).mockImplementation(
      async () => `storage_new_${uploaded++}` as Id<"_storage">,
    );
    URL.createObjectURL = vi.fn(() => "blob:preview");
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates a new listing from the filled form", async () => {
    createTool.mockResolvedValue("tool_new");
    const { onSaved } = renderDialog();

    expect(screen.getByRole("dialog", { name: "Add a tool" })).toBeInTheDocument();
    await fillNewTool();
    await addPhotos("front.jpg", "side.jpg");
    await userEvent.click(screen.getByRole("button", { name: "List tool" }));

    expect(uploadToolImage).toHaveBeenCalledTimes(2);
    expect(createTool).toHaveBeenCalledWith({
      name: "Cordless drill",
      category: "power_tools",
      condition: "good",
      description: "18V with two batteries.",
      imageIds: ["storage_new_0", "storage_new_1"],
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
      imageIds: ["storage_ladder"],
    });
    expect(uploadToolImage).not.toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledWith("Tall ladder");
  });

  it("uploads only the new photos when editing, keeping the chosen order", async () => {
    updateTool.mockResolvedValue(null);
    renderDialog(LADDER);

    await addPhotos("extra.jpg");
    await screen.findByRole("img", { name: "Photo 2" });
    await userEvent.click(screen.getByRole("button", { name: "Make photo 2 the cover" }));
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(uploadToolImage).toHaveBeenCalledTimes(1);
    expect(updateTool).toHaveBeenCalledWith(
      expect.objectContaining({ imageIds: ["storage_new_0", "storage_ladder"] }),
    );
  });

  it("asks for a photo before saving a new listing", async () => {
    renderDialog();

    await fillNewTool();
    await userEvent.click(screen.getByRole("button", { name: "List tool" }));

    expect(screen.getByLabelText("Photos")).toHaveAccessibleDescription(/at least one photo/i);
    expect(createTool).not.toHaveBeenCalled();
  });

  it("shows a message and keeps the dialog open when a photo upload fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(uploadToolImage).mockRejectedValue(new Error("upload_failed"));
    const { onSaved } = renderDialog();

    await fillNewTool();
    await addPhotos("front.jpg");
    await userEvent.click(screen.getByRole("button", { name: "List tool" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't upload/i);
    expect(createTool).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("explains when the server rejects the photos", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    updateTool.mockRejectedValue(new ConvexError({ code: "INVALID_IMAGE" }));
    renderDialog(LADDER);

    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/photo/i);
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
