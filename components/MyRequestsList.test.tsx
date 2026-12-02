import { render, screen, within } from "@testing-library/react";
import { useQuery } from "convex/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useUserSync, type UserSyncStatus } from "@/components/providers/UserSync";
import type { Id } from "@/convex/_generated/dataModel";
import { formatLocalIsoDate } from "@/lib/local-date";
import { MyRequestsList, type MyRequest } from "./MyRequestsList";

vi.mock("convex/react", () => ({ useQuery: vi.fn() }));
vi.mock("@/components/providers/UserSync", () => ({ useUserSync: vi.fn() }));

const DRILL_REQUEST: MyRequest = {
  _id: "loan_drill" as Id<"loans">,
  requestedAt: new Date(2026, 10, 28, 9, 30).getTime(),
  startDate: "2026-12-10",
  endDate: "2026-12-12",
  status: "requested",
  toolName: "Cordless drill",
  toolCategory: "power_tools",
  isLenderTrusted: false,
};
const DELETED_TOOL_REQUEST: MyRequest = {
  _id: "loan_gone" as Id<"loans">,
  requestedAt: new Date(2026, 9, 20, 18, 0).getTime(),
  startDate: "2026-11-01",
  endDate: "2026-11-02",
  status: "declined",
  toolName: null,
  toolCategory: null,
  isLenderTrusted: false,
};

function mockSync(status: UserSyncStatus) {
  vi.mocked(useUserSync).mockReturnValue({ status, errorMessage: null, retry: vi.fn() });
}

describe("MyRequestsList", () => {
  beforeEach(() => {
    vi.mocked(useQuery).mockReset();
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

  it("points to the catalog when there are no requests yet", () => {
    vi.mocked(useQuery).mockReturnValue([]);

    render(<MyRequestsList />);

    expect(screen.getByText(/you have not requested any tools yet/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /browse tools/i })).toHaveAttribute("href", "/tools");
  });

  it("lists each request with its tool, category and status", () => {
    vi.mocked(useQuery).mockReturnValue([DRILL_REQUEST]);

    render(<MyRequestsList />);

    const [item] = screen.getAllByRole("listitem");
    expect(within(item).getByRole("heading", { name: "Cordless drill" })).toBeInTheDocument();
    expect(within(item).getByText("Power tools")).toBeInTheDocument();
    expect(within(item).getByText("Pending")).toBeInTheDocument();
    expect(within(item).queryByText("Trusted Lender")).not.toBeInTheDocument();
  });

  it("shows the Trusted Lender badge when the lender is trusted", () => {
    vi.mocked(useQuery).mockReturnValue([{ ...DRILL_REQUEST, isLenderTrusted: true }]);

    render(<MyRequestsList />);

    const [item] = screen.getAllByRole("listitem");
    expect(within(item).getByText("Trusted Lender")).toBeInTheDocument();
  });

  it("shows when each request was made", () => {
    vi.mocked(useQuery).mockReturnValue([DRILL_REQUEST]);

    render(<MyRequestsList />);

    const [item] = screen.getAllByRole("listitem");
    expect(within(item).getByText(/requested/i)).toHaveTextContent(
      `Requested ${formatLocalIsoDate("2026-11-28")}`,
    );
  });

  it("labels a request whose tool no longer exists", () => {
    vi.mocked(useQuery).mockReturnValue([DELETED_TOOL_REQUEST]);

    render(<MyRequestsList />);

    const [item] = screen.getAllByRole("listitem");
    expect(within(item).getByRole("heading", { name: "Removed tool" })).toBeInTheDocument();
    expect(within(item).getByText("Declined")).toBeInTheDocument();
  });
});
