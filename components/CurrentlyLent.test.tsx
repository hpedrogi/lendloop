import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useMutation, useQuery } from "convex/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useUserSync, type UserSyncStatus } from "@/components/providers/UserSync";
import type { Id } from "@/convex/_generated/dataModel";
import { CurrentlyLent } from "./CurrentlyLent";
import type { LentItem } from "./LentItemCard";

vi.mock("convex/react", () => ({ useQuery: vi.fn(), useMutation: vi.fn() }));
vi.mock("@/components/providers/UserSync", () => ({ useUserSync: vi.fn() }));
vi.mock("@/lib/use-today", () => ({ useToday: () => "2026-12-03" }));
vi.mock("@/lib/use-now", () => ({ useNow: () => Date.UTC(2026, 11, 3, 12) }));

const ITEM: LentItem = {
  _id: "loan_drill" as Id<"loans">,
  startDate: "2026-12-02",
  endDate: "2026-12-06",
  toolName: "Drill",
  toolCategory: "power_tools",
  toolImageUrl: null,
  borrowerName: "Sam",
  lifecycle: [
    { step: "request_received", status: "sent", at: Date.UTC(2026, 11, 1), scheduledFor: null },
    { step: "request_approved", status: "sent", at: Date.UTC(2026, 11, 1), scheduledFor: null },
    { step: "loan_started", status: "pending", at: null, scheduledFor: "2026-12-02" },
    { step: "due_soon_reminder", status: "pending", at: null, scheduledFor: "2026-12-05" },
    { step: "overdue_reminder", status: "pending", at: null, scheduledFor: "2026-12-08" },
  ],
};

function mockSync(status: UserSyncStatus) {
  vi.mocked(useUserSync).mockReturnValue({ status, errorMessage: null, retry: vi.fn() });
}

describe("CurrentlyLent", () => {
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
    vi.mocked(useMutation).mockReturnValue(vi.fn() as unknown as ReturnType<typeof useMutation>);
    mockSync("synced");
  });

  it("skips the query until the profile is synced", () => {
    mockSync("syncing");
    vi.mocked(useQuery).mockReturnValue(undefined);

    render(<CurrentlyLent />);

    expect(vi.mocked(useQuery).mock.calls[0][1]).toBe("skip");
  });

  it("asks for the lender's loans as of the local day", () => {
    vi.mocked(useQuery).mockReturnValue([]);

    render(<CurrentlyLent />);

    expect(vi.mocked(useQuery).mock.calls[0][1]).toEqual({ today: "2026-12-03" });
  });

  it("renders nothing while nothing is lent out", () => {
    vi.mocked(useQuery).mockReturnValue([]);

    const { container } = render(<CurrentlyLent />);

    expect(container).toBeEmptyDOMElement();
  });

  it("shows a card for each lent item", () => {
    vi.mocked(useQuery).mockReturnValue([ITEM]);

    render(<CurrentlyLent />);

    expect(screen.getByRole("heading", { name: "Currently lent" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Drill" })).toBeInTheDocument();
  });

  it("lists the lent items in the reverse of the query's newest-first order", () => {
    const newer: LentItem = { ...ITEM, _id: "loan_tent" as Id<"loans">, toolName: "Tent" };
    vi.mocked(useQuery).mockReturnValue([newer, ITEM]);

    render(<CurrentlyLent />);

    const list = screen.getByRole("list", { name: "Currently lent" });
    expect(
      within(list)
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(["Drill", "Tent"]);
  });

  it("opens the return dialog for the chosen loan", async () => {
    vi.mocked(useQuery).mockReturnValue([ITEM]);
    render(<CurrentlyLent />);

    await userEvent.click(screen.getByRole("button", { name: "Mark Drill returned" }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
