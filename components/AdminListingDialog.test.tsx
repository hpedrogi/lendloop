import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import type { AdminListing } from "@/lib/admin-filters";
import { AdminListingDialog } from "./AdminListingDialog";

const DRILL: AdminListing = {
  _id: "tool_drill" as Id<"tools">,
  name: "Cordless drill",
  category: "power_tools",
  condition: "good",
  description: "Two batteries and a charger.",
  imageUrls: [
    "https://deployment.test/api/storage/drill-front",
    "https://deployment.test/api/storage/drill-case",
  ],
  ownerName: "Mia Member",
  isOwnerTrusted: true,
};

function renderDialog(listing: AdminListing = DRILL) {
  const onClose = vi.fn();
  render(<AdminListingDialog listing={listing} onClose={onClose} />);
  return { onClose, dialog: screen.getByRole("dialog", { name: listing.name }) };
}

describe("AdminListingDialog", () => {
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

  it("shows the owner and their Trusted Lender badge", () => {
    const { dialog } = renderDialog();

    expect(within(dialog).getByText("Mia Member")).toBeInTheDocument();
    expect(within(dialog).getByText("Trusted Lender")).toBeInTheDocument();
  });

  it("shows every field read-only", () => {
    const { dialog } = renderDialog();

    const fields = {
      Name: "Cordless drill",
      Category: "Power tools",
      Condition: "Good",
      Description: "Two batteries and a charger.",
    };
    for (const [label, value] of Object.entries(fields)) {
      const field = within(dialog).getByLabelText(label);
      expect(field).toHaveValue(value);
      expect(field).toHaveAttribute("readonly");
    }
  });

  it("shows the cover whole and switches photos from the thumbnails", async () => {
    const { dialog } = renderDialog();

    expect(
      within(dialog).getByRole("img", { name: "photo 1 of Cordless drill (cover)" }),
    ).toHaveClass("object-contain");
    const thumbnails = within(within(dialog).getByRole("list", { name: "Photos" })).getAllByRole(
      "button",
    );
    expect(thumbnails).toHaveLength(2);
    expect(thumbnails[0]).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Show photo 2 of Cordless drill" }),
    );

    expect(
      within(dialog).getByRole("img", { name: "photo 2 of Cordless drill" }),
    ).toBeInTheDocument();
    expect(thumbnails[1]).toHaveAttribute("aria-pressed", "true");
  });

  it("shows no thumbnails for a single photo", () => {
    const { dialog } = renderDialog({ ...DRILL, imageUrls: [DRILL.imageUrls[0]] });

    expect(within(dialog).queryByRole("list", { name: "Photos" })).not.toBeInTheDocument();
    expect(within(dialog).getAllByRole("button")).toHaveLength(1);
  });

  it("says so when the listing has no photos or no owner", () => {
    const { dialog } = renderDialog({ ...DRILL, imageUrls: [], ownerName: null });

    expect(within(dialog).getByText("This listing has no photos.")).toBeInTheDocument();
    expect(within(dialog).getByText("a former member")).toBeInTheDocument();
  });

  it("closes", async () => {
    const { onClose, dialog } = renderDialog();

    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));

    expect(onClose).toHaveBeenCalled();
  });
});
