import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useMutation, useQuery } from "convex/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useUserSync, type UserSyncStatus } from "@/components/providers/UserSync";
import type { Id } from "@/convex/_generated/dataModel";
import { MyListings, type MyListing } from "./MyListings";

vi.mock("convex/react", () => ({ useQuery: vi.fn(), useMutation: vi.fn() }));
vi.mock("@/components/providers/UserSync", () => ({ useUserSync: vi.fn() }));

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
const mutate = vi.fn();

function mockSync(status: UserSyncStatus) {
  vi.mocked(useUserSync).mockReturnValue({ status, errorMessage: null, retry: vi.fn() });
}

describe("MyListings", () => {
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
    vi.mocked(useQuery).mockReset();
    mutate.mockReset();
    vi.mocked(useMutation).mockReturnValue(mutate as unknown as ReturnType<typeof useMutation>);
    mockSync("synced");
  });

  it("skips the query until the profile is synced", () => {
    mockSync("syncing");
    vi.mocked(useQuery).mockReturnValue(undefined);

    render(<MyListings header={<h1>My listings</h1>} />);

    expect(vi.mocked(useQuery).mock.calls[0][1]).toBe("skip");
    expect(screen.getByText(/loading your listings/i)).toBeInTheDocument();
  });

  // Until the member is synced the Convex client may not be authenticated yet,
  // and the form's photo upload would fail as signed out.
  it.each<UserSyncStatus>(["idle", "syncing", "error"])(
    "keeps the header Add a tool button unavailable while the profile is %s",
    async (status) => {
      mockSync(status);
      vi.mocked(useQuery).mockReturnValue(undefined);
      render(<MyListings header={<h1>My listings</h1>} />);
      const topButton = screen.getByRole("button", { name: "Add a tool" });

      await userEvent.click(topButton);

      expect(topButton).toHaveAttribute("aria-disabled", "true");
      expect(screen.queryByRole("dialog", { name: "Add a tool" })).not.toBeInTheDocument();
    },
  );

  it("invites the user to list a first tool when there are none", () => {
    vi.mocked(useQuery).mockReturnValue([]);

    render(<MyListings header={<h1>My listings</h1>} />);

    expect(screen.getByText(/you are not lending any tools yet/i)).toBeInTheDocument();
    expect(
      within(screen.getByRole("list", { name: "My listings" })).getByRole("button", {
        name: "Add a tool",
      }),
    ).toBeInTheDocument();
  });

  it("offers a Add a tool button next to the page header", async () => {
    vi.mocked(useQuery).mockReturnValue([LADDER]);
    render(<MyListings header={<h1>My listings</h1>} />);

    const headerRow = screen.getByRole("heading", { level: 1, name: "My listings" }).parentElement;
    if (headerRow === null) {
      throw new Error("The header is not wrapped");
    }
    const topButton = within(headerRow).getByRole("button", { name: "Add a tool" });
    expect(topButton).not.toHaveAttribute("aria-disabled");

    await userEvent.click(topButton);

    expect(screen.getByRole("dialog", { name: "Add a tool" })).toBeInTheDocument();
  });

  it("places extra content between the header and the listings", () => {
    vi.mocked(useQuery).mockReturnValue([LADDER]);

    render(
      <MyListings header={<h1>My listings</h1>}>
        <p>Currently lent block</p>
      </MyListings>,
    );

    expect(screen.getByText("Currently lent block")).toBeInTheDocument();
  });

  it("ends the grid with a single card to list a new tool", () => {
    vi.mocked(useQuery).mockReturnValue([LADDER]);

    render(<MyListings header={<h1>My listings</h1>} />);

    const cards = within(screen.getByRole("list", { name: "My listings" })).getAllByRole(
      "listitem",
    );
    expect(cards).toHaveLength(2);
    expect(within(cards[1]).getByRole("button", { name: "Add a tool" })).toBeInTheDocument();
    expect(within(cards[0]).queryByRole("button", { name: "Add a tool" })).not.toBeInTheDocument();
  });

  it("shows each listing with its details and actions", () => {
    vi.mocked(useQuery).mockReturnValue([LADDER]);

    render(<MyListings header={<h1>My listings</h1>} />);

    const [item] = screen.getAllByRole("listitem");
    expect(within(item).getByRole("heading", { name: "Ladder" })).toBeInTheDocument();
    expect(within(item).getByText("Hand tools")).toBeInTheDocument();
    expect(within(item).getByText("Fair")).toBeInTheDocument();
    expect(within(item).getByText("Three meters.")).toBeInTheDocument();
    expect(within(item).getByRole("button", { name: "Edit Ladder" })).toBeInTheDocument();
    expect(within(item).getByRole("button", { name: "Remove Ladder" })).toBeInTheDocument();
    expect(within(item).queryByText("Trusted Lender")).not.toBeInTheDocument();
  });

  it("shows the Trusted Lender badge on a trusted owner's listings", () => {
    vi.mocked(useQuery).mockReturnValue([{ ...LADDER, isOwnerTrusted: true }]);

    render(<MyListings header={<h1>My listings</h1>} />);

    const [item] = screen.getAllByRole("listitem");
    expect(within(item).getByText("Trusted Lender")).toBeInTheDocument();
  });

  it("opens the empty form from the add card", async () => {
    vi.mocked(useQuery).mockReturnValue([]);
    render(<MyListings header={<h1>My listings</h1>} />);

    await userEvent.click(
      within(screen.getByRole("list", { name: "My listings" })).getByRole("button", {
        name: "Add a tool",
      }),
    );

    expect(screen.getByRole("dialog", { name: "Add a tool" })).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("");
  });

  it("opens the pre-filled form from a listing's Edit button", async () => {
    vi.mocked(useQuery).mockReturnValue([LADDER]);
    render(<MyListings header={<h1>My listings</h1>} />);

    await userEvent.click(screen.getByRole("button", { name: "Edit Ladder" }));

    expect(screen.getByRole("dialog", { name: "Edit Ladder" })).toBeInTheDocument();
  });

  it("confirms the removal and reports it once done", async () => {
    mutate.mockResolvedValue(null);
    vi.mocked(useQuery).mockReturnValue([LADDER]);
    render(<MyListings header={<h1>My listings</h1>} />);

    await userEvent.click(screen.getByRole("button", { name: "Remove Ladder" }));
    await userEvent.click(screen.getByRole("button", { name: "Remove listing" }));

    expect(mutate).toHaveBeenCalledWith({ toolId: LADDER._id });
    expect(await screen.findByRole("status")).toHaveTextContent(/ladder was removed/i);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
