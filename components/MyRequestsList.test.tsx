import { render, screen, within } from "@testing-library/react";
import { useQuery } from "convex/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useUserSync, type UserSyncStatus } from "@/components/providers/UserSync";
import type { Id } from "@/convex/_generated/dataModel";
import { formatLocalIsoDate } from "@/lib/local-date";
import { useToday } from "@/lib/use-today";
import { MyRequestsList, type MyRequest } from "./MyRequestsList";

vi.mock("convex/react", () => ({ useQuery: vi.fn() }));
vi.mock("@/components/providers/UserSync", () => ({ useUserSync: vi.fn() }));
vi.mock("@/lib/use-today", () => ({ useToday: vi.fn() }));

const TODAY = "2026-12-03";

const PENDING_DRILL: MyRequest = {
  _id: "loan_drill" as Id<"loans">,
  requestedAt: new Date(2026, 10, 28, 9, 30).getTime(),
  approvedAt: null,
  startDate: "2026-12-10",
  endDate: "2026-12-12",
  status: "requested",
  toolName: "Cordless drill",
  toolCategory: "power_tools",
  toolImageUrl: "https://example.test/drill.jpg",
  isLenderTrusted: false,
};
const PENDING_TENT: MyRequest = {
  ...PENDING_DRILL,
  _id: "loan_tent" as Id<"loans">,
  toolName: "Family tent",
  toolCategory: "camping",
  toolImageUrl: null,
};
const ACTIVE_LADDER: MyRequest = {
  ...PENDING_DRILL,
  _id: "loan_ladder" as Id<"loans">,
  status: "approved",
  approvedAt: new Date(2026, 10, 30).getTime(),
  startDate: "2026-12-01",
  endDate: "2026-12-05",
  toolName: "Ladder",
};
const OVERDUE_WASHER: MyRequest = {
  ...ACTIVE_LADDER,
  _id: "loan_washer" as Id<"loans">,
  startDate: "2026-11-20",
  endDate: "2026-11-30",
  toolName: "Pressure washer",
};
const UPCOMING_MOWER: MyRequest = {
  ...ACTIVE_LADDER,
  _id: "loan_mower" as Id<"loans">,
  startDate: "2026-12-08",
  endDate: "2026-12-09",
  toolName: "Lawn mower",
};

function mockSync(status: UserSyncStatus) {
  vi.mocked(useUserSync).mockReturnValue({ status, errorMessage: null, retry: vi.fn() });
}

function headingsIn(listName: string) {
  return within(screen.getByRole("list", { name: listName }))
    .getAllByRole("heading")
    .map((heading) => heading.textContent);
}

function pendingItemFor(toolName: string) {
  const item = within(screen.getByRole("list", { name: "Waiting for approval" }))
    .getAllByRole("listitem")
    .find((candidate) => within(candidate).queryByRole("heading", { name: toolName }) !== null);
  if (item === undefined) {
    throw new Error(`no pending request for ${toolName}`);
  }
  return item;
}

describe("MyRequestsList", () => {
  beforeEach(() => {
    vi.mocked(useQuery).mockReset();
    vi.mocked(useToday).mockReturnValue(TODAY);
    mockSync("synced");
  });

  it("skips the query until the profile is synced", () => {
    mockSync("syncing");
    vi.mocked(useQuery).mockReturnValue(undefined);

    render(<MyRequestsList />);

    expect(vi.mocked(useQuery).mock.calls[0][1]).toBe("skip");
    expect(screen.getByText(/loading your requests/i)).toBeInTheDocument();
  });

  it("shows a loading message while the requests are on their way", () => {
    vi.mocked(useQuery).mockReturnValue(undefined);

    render(<MyRequestsList />);

    expect(screen.getByText(/loading your requests/i)).toBeInTheDocument();
  });

  it("keeps loading until the local day is known", () => {
    vi.mocked(useToday).mockReturnValue(null);
    vi.mocked(useQuery).mockReturnValue([ACTIVE_LADDER]);

    render(<MyRequestsList />);

    expect(screen.getByText(/loading your requests/i)).toBeInTheDocument();
  });

  it("points to the catalog when there is nothing borrowed or pending", () => {
    vi.mocked(useQuery).mockReturnValue([]);

    render(<MyRequestsList />);

    expect(screen.getByText(/you are not borrowing or waiting for any tool/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /browse tools/i })).toHaveAttribute("href", "/tools");
  });

  it("puts approved loans on top, the most urgent first, and pending requests below", () => {
    vi.mocked(useQuery).mockReturnValue([
      PENDING_DRILL,
      UPCOMING_MOWER,
      ACTIVE_LADDER,
      PENDING_TENT,
      OVERDUE_WASHER,
    ]);

    render(<MyRequestsList />);

    expect(screen.getByRole("heading", { name: "Borrowing (3)" })).toBeInTheDocument();
    expect(headingsIn("Borrowing")).toEqual(["Pressure washer", "Ladder", "Lawn mower"]);
    expect(screen.getByRole("heading", { name: "Waiting for approval (2)" })).toBeInTheDocument();
    expect(headingsIn("Waiting for approval")).toEqual(["Cordless drill", "Family tent"]);
  });

  it("lays out pending requests two per row", () => {
    vi.mocked(useQuery).mockReturnValue([PENDING_DRILL, PENDING_TENT]);

    render(<MyRequestsList />);

    expect(screen.getByRole("list", { name: "Waiting for approval" })).toHaveClass(
      "md:grid-cols-2",
    );
  });

  it("shows each pending request with its photo, dates and status", () => {
    vi.mocked(useQuery).mockReturnValue([PENDING_DRILL]);

    render(<MyRequestsList />);

    const item = pendingItemFor("Cordless drill");
    expect(within(item).getByRole("img", { name: "Photo of Cordless drill" })).toBeInTheDocument();
    expect(within(item).getByText("Power tools")).toBeInTheDocument();
    expect(within(item).getByText("Pending")).toBeInTheDocument();
    expect(within(item).getByText(/requested/i)).toHaveTextContent(
      `Requested ${formatLocalIsoDate("2026-11-28")}`,
    );
    expect(
      within(item).getByText(formatLocalIsoDate("2026-12-10"), { exact: false }),
    ).toBeInTheDocument();
  });

  it("shows the Trusted Lender badge on a pending request when the lender is trusted", () => {
    vi.mocked(useQuery).mockReturnValue([{ ...PENDING_DRILL, isLenderTrusted: true }]);

    render(<MyRequestsList />);

    expect(
      within(pendingItemFor("Cordless drill")).getByText("Trusted Lender"),
    ).toBeInTheDocument();
  });

  it("labels a pending request whose tool no longer exists", () => {
    vi.mocked(useQuery).mockReturnValue([{ ...PENDING_DRILL, toolName: null, toolCategory: null }]);

    render(<MyRequestsList />);

    expect(pendingItemFor("Removed tool")).toBeInTheDocument();
  });

  it("says when nothing is borrowed yet but requests are pending", () => {
    vi.mocked(useQuery).mockReturnValue([PENDING_DRILL]);

    render(<MyRequestsList />);

    expect(screen.getByText(/you are not borrowing anything right now/i)).toBeInTheDocument();
  });

  it("says when no request is waiting for an answer", () => {
    vi.mocked(useQuery).mockReturnValue([ACTIVE_LADDER]);

    render(<MyRequestsList />);

    expect(screen.getByText(/no requests are waiting for an answer/i)).toBeInTheDocument();
  });
});
