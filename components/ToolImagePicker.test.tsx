import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import { TOOL_IMAGES_MAX } from "@/convex/lib/constants";
import { prepareToolImage, type ToolImageDraft } from "@/lib/tool-image";
import { ToolImagePicker } from "./ToolImagePicker";

vi.mock("@/lib/tool-image", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tool-image")>()),
  // jsdom cannot decode or draw images, so re-encoding is stubbed.
  prepareToolImage: vi.fn(),
}));

const STORED: ToolImageDraft = {
  kind: "stored",
  key: "stored_1",
  storageId: "storage_1" as Id<"_storage">,
  url: "https://deployment.test/api/storage/one",
};

function photo(name: string, type = "image/jpeg") {
  return new File(["bytes"], name, { type });
}

let latest: ToolImageDraft[] = [];

function Harness({ initial = [], error }: { initial?: ToolImageDraft[]; error?: string }) {
  const [images, setImages] = useState(initial);
  useEffect(() => {
    latest = images;
  }, [images]);
  return <ToolImagePicker images={images} onChange={setImages} error={error} />;
}

describe("ToolImagePicker", () => {
  beforeEach(() => {
    latest = [];
    vi.mocked(prepareToolImage).mockImplementation(
      async (file) => new Blob([file.name], { type: "image/jpeg" }),
    );
    let next = 0;
    URL.createObjectURL = vi.fn(() => `blob:preview-${next++}`);
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("adds the chosen photos as previews, first one as cover", async () => {
    render(<Harness />);

    await userEvent.upload(screen.getByLabelText("Photos"), [photo("a.jpg"), photo("b.jpg")]);

    expect(await screen.findByRole("img", { name: "Photo 1 (cover)" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Photo 2" })).toBeInTheDocument();
    expect(screen.getByText(`2 of ${TOOL_IMAGES_MAX}`)).toBeInTheDocument();
    expect(latest.map((image) => image.kind)).toEqual(["new", "new"]);
  });

  it("shows the photos a listing already has", () => {
    render(<Harness initial={[STORED]} />);

    expect(screen.getByRole("img", { name: "Photo 1 (cover)" })).toBeInTheDocument();
  });

  it(`keeps only ${TOOL_IMAGES_MAX} photos and explains why`, async () => {
    render(<Harness />);
    const files = Array.from({ length: TOOL_IMAGES_MAX + 1 }, (_, index) => photo(`${index}.jpg`));

    await userEvent.upload(screen.getByLabelText("Photos"), files);

    expect(await screen.findByRole("alert")).toHaveTextContent(`up to ${TOOL_IMAGES_MAX} photos`);
    await waitFor(() => expect(latest).toHaveLength(TOOL_IMAGES_MAX));
    expect(screen.getByLabelText("Photos")).toBeDisabled();
  });

  it("refuses a file that is not a supported image", async () => {
    render(<Harness />);

    await userEvent.upload(screen.getByLabelText("Photos"), photo("doc.gif", "image/gif"), {
      applyAccept: false,
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(/JPEG, PNG or WebP/);
    expect(latest).toHaveLength(0);
  });

  it("reports a photo the browser could not read", async () => {
    vi.mocked(prepareToolImage).mockRejectedValue(new Error("decode failed"));
    render(<Harness />);

    await userEvent.upload(screen.getByLabelText("Photos"), photo("broken.jpg"));

    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't read/i);
    expect(latest).toHaveLength(0);
  });

  it("removes a photo and frees its preview", async () => {
    render(<Harness />);
    await userEvent.upload(screen.getByLabelText("Photos"), [photo("a.jpg"), photo("b.jpg")]);
    await screen.findByRole("img", { name: "Photo 2" });

    await userEvent.click(screen.getByRole("button", { name: "Remove photo 1" }));

    expect(latest).toHaveLength(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview-0");
  });

  it("moves a photo to the cover position", async () => {
    render(<Harness initial={[STORED]} />);
    await userEvent.upload(screen.getByLabelText("Photos"), photo("b.jpg"));
    await screen.findByRole("img", { name: "Photo 2" });

    await userEvent.click(screen.getByRole("button", { name: "Make photo 2 the cover" }));

    expect(latest.map((image) => image.kind)).toEqual(["new", "stored"]);
  });

  it("offers a cover slot and four photo slots while empty", () => {
    render(<Harness />);

    expect(screen.getByRole("button", { name: "Add cover photo" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add photo" })).toHaveLength(TOOL_IMAGES_MAX - 1);
  });

  it("opens the file chooser from an empty slot", async () => {
    render(<Harness initial={[STORED]} />);
    const input = screen.getByLabelText("Photos");
    const click = vi.spyOn(input, "click");

    await userEvent.click(screen.getAllByRole("button", { name: "Add photo" })[0]);

    expect(click).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Add cover photo" })).not.toBeInTheDocument();
  });

  it("links the field error to the input", () => {
    render(<Harness error="Add at least one photo." />);

    expect(screen.getByLabelText("Photos")).toHaveAccessibleDescription(/add at least one photo/i);
  });
});
