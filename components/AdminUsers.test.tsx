import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import type { AdminUser } from "@/lib/admin-filters";
import { AdminUsers } from "./AdminUsers";

vi.mock("convex/react", () => ({ useQuery: vi.fn(), useMutation: vi.fn() }));

const MIA: AdminUser = {
  _id: "user_mia" as Id<"users">,
  name: "Mia Member",
  role: "user",
  isTrustedLender: false,
  activeListings: 2,
  memberSince: new Date(2026, 0, 15).getTime(),
};
const TOM: AdminUser = {
  ...MIA,
  _id: "user_tom" as Id<"users">,
  name: "Tom Trusted",
  isTrustedLender: true,
  activeListings: 0,
};
const setTrustedLender = vi.fn();

function rowFor(name: string) {
  const row = screen
    .getAllByRole("listitem")
    .find((item) => within(item).queryByRole("heading", { name }) !== null);
  if (row === undefined) {
    throw new Error(`No row for ${name}`);
  }
  return row;
}

describe("AdminUsers", () => {
  beforeEach(() => {
    setTrustedLender.mockReset();
    setTrustedLender.mockResolvedValue(null);
    vi.mocked(useMutation).mockReturnValue(
      setTrustedLender as unknown as ReturnType<typeof useMutation>,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows a loading state", () => {
    vi.mocked(useQuery).mockReturnValue(undefined);
    render(<AdminUsers />);

    expect(screen.getByText(/loading members/i)).toBeInTheDocument();
  });

  it("lists members with their role, listings and trust badge", () => {
    vi.mocked(useQuery).mockReturnValue([MIA, TOM]);
    render(<AdminUsers />);

    expect(within(rowFor("Mia Member")).getByText(/2 active listings/i)).toBeInTheDocument();
    expect(within(rowFor("Tom Trusted")).getByText("Trusted Lender")).toBeInTheDocument();
    expect(within(rowFor("Mia Member")).queryByText("Trusted Lender")).not.toBeInTheDocument();
  });

  it("marks a member as Trusted Lender", async () => {
    vi.mocked(useQuery).mockReturnValue([MIA]);
    render(<AdminUsers />);

    await userEvent.click(
      within(rowFor("Mia Member")).getByRole("button", {
        name: "Mark Mia Member as Trusted Lender",
      }),
    );

    expect(setTrustedLender).toHaveBeenCalledWith({ userId: MIA._id, isTrusted: true });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Mia Member is now a Trusted Lender.",
    );
  });

  it("removes the Trusted Lender badge", async () => {
    vi.mocked(useQuery).mockReturnValue([TOM]);
    render(<AdminUsers />);

    await userEvent.click(
      screen.getByRole("button", { name: "Remove Trusted Lender from Tom Trusted" }),
    );

    expect(setTrustedLender).toHaveBeenCalledWith({ userId: TOM._id, isTrusted: false });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Tom Trusted is no longer a Trusted Lender.",
    );
  });

  it("shows a friendly message when the change fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    setTrustedLender.mockRejectedValue(new ConvexError({ code: "FORBIDDEN" }));
    vi.mocked(useQuery).mockReturnValue([MIA]);
    render(<AdminUsers />);

    await userEvent.click(
      screen.getByRole("button", { name: "Mark Mia Member as Trusted Lender" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You don't have permission to do that.",
    );
  });

  it("filters members by name, trust and role, and clears the filters", async () => {
    const ADA: AdminUser = {
      ...MIA,
      _id: "user_ada" as Id<"users">,
      name: "Ada Admin",
      role: "admin",
    };
    vi.mocked(useQuery).mockReturnValue([MIA, TOM, ADA]);
    render(<AdminUsers />);

    await userEvent.type(screen.getByLabelText("Search by name"), "tom");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Showing 1 of 3 members")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    await userEvent.selectOptions(screen.getByLabelText("Trust"), "Not trusted");
    await userEvent.selectOptions(screen.getByLabelText("Role"), "Admin");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(rowFor("Ada Admin")).toBeInTheDocument();
  });

  it("explains when no member matches the filters", async () => {
    vi.mocked(useQuery).mockReturnValue([MIA]);
    render(<AdminUsers />);

    await userEvent.type(screen.getByLabelText("Search by name"), "nobody");

    expect(screen.getByText(/no members match these filters/i)).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  });
});
