import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useMutation, useQuery } from "convex/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import type { AdminListing } from "@/lib/admin-filters";
import { AdminListings } from "./AdminListings";

vi.mock("convex/react", () => ({ useQuery: vi.fn(), useMutation: vi.fn() }));

const DRILL: AdminListing = {
  _id: "tool_drill" as Id<"tools">,
  name: "Cordless drill",
  category: "power_tools",
  condition: "good",
  description: "Two batteries and a charger.",
  imageUrls: [],
  ownerName: "Mia Member",
  isOwnerTrusted: true,
};
const ORPHAN: AdminListing = {
  ...DRILL,
  _id: "tool_orphan" as Id<"tools">,
  name: "Old ladder",
  ownerName: null,
  isOwnerTrusted: false,
};
const removeAnyTool = vi.fn();

describe("AdminListings", () => {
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
    removeAnyTool.mockReset();
    removeAnyTool.mockResolvedValue(null);
    vi.mocked(useMutation).mockReturnValue(
      removeAnyTool as unknown as ReturnType<typeof useMutation>,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows a loading state", () => {
    vi.mocked(useQuery).mockReturnValue(undefined);
    render(<AdminListings />);

    expect(screen.getByText(/loading listings/i)).toBeInTheDocument();
  });

  it("shows an empty state", () => {
    vi.mocked(useQuery).mockReturnValue([]);
    render(<AdminListings />);

    expect(screen.getByText(/no active listings/i)).toBeInTheDocument();
  });

  it("shows each listing's cover photo", () => {
    vi.mocked(useQuery).mockReturnValue([
      { ...DRILL, imageUrls: ["https://deployment.test/api/storage/drill"] },
      ORPHAN,
    ]);
    render(<AdminListings />);

    expect(screen.getByRole("img", { name: "Photo of Cordless drill" })).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Photo of Old ladder" })).not.toBeInTheDocument();
  });

  it("opens a read-only view of a listing when its card is clicked", async () => {
    vi.mocked(useQuery).mockReturnValue([DRILL]);
    render(<AdminListings />);

    await userEvent.click(screen.getByRole("button", { name: "View Cordless drill" }));

    const dialog = screen.getByRole("dialog", { name: "Cordless drill" });
    expect(within(dialog).getByText("Mia Member")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Description")).toHaveValue(
      "Two batteries and a charger.",
    );
  });

  it("lists every listing with its owner", () => {
    vi.mocked(useQuery).mockReturnValue([DRILL, ORPHAN]);
    render(<AdminListings />);

    const [drillRow, orphanRow] = screen.getAllByRole("listitem");
    expect(within(drillRow).getByText(/Mia Member/)).toBeInTheDocument();
    expect(within(drillRow).getByText("Trusted Lender")).toBeInTheDocument();
    expect(within(orphanRow).getByText(/a former member/)).toBeInTheDocument();
  });

  it("removes a listing after confirmation", async () => {
    vi.mocked(useQuery).mockReturnValue([DRILL]);
    render(<AdminListings />);

    await userEvent.click(screen.getByRole("button", { name: "Remove Cordless drill" }));
    expect(screen.getByRole("dialog", { name: "Remove Cordless drill?" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove listing" }));

    expect(removeAnyTool).toHaveBeenCalledWith({ toolId: DRILL._id });
    expect(await screen.findByRole("status")).toHaveTextContent("Cordless drill was removed.");
  });

  it("filters listings by tool or owner name and by category", async () => {
    const TENT: AdminListing = {
      ...DRILL,
      _id: "tool_tent" as Id<"tools">,
      name: "Family tent",
      category: "camping",
      ownerName: "Tom Plain",
    };
    vi.mocked(useQuery).mockReturnValue([DRILL, TENT, ORPHAN]);
    render(<AdminListings />);

    await userEvent.type(screen.getByLabelText("Search by tool or owner"), "tom");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Showing 1 of 3 listings")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    await userEvent.selectOptions(screen.getByLabelText("Category"), "Power tools");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("explains when no listing matches the filters", async () => {
    vi.mocked(useQuery).mockReturnValue([DRILL]);
    render(<AdminListings />);

    await userEvent.type(screen.getByLabelText("Search by tool or owner"), "nothing");

    expect(screen.getByText(/no listings match these filters/i)).toBeInTheDocument();
  });
});
