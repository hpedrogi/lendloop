import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useQuery } from "convex/react";
import { getFunctionName, type FunctionReference } from "convex/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_DASHBOARD_LOANS_LIMIT, LOAN_STATUSES } from "@/convex/lib/constants";
import { formatLocalIsoDate } from "@/lib/local-date";
import { useToday } from "@/lib/use-today";
import { AdminDashboard, type AdminDashboardData } from "./AdminDashboard";

vi.mock("convex/react", () => ({ useQuery: vi.fn() }));
vi.mock("@/lib/use-today", () => ({ useToday: vi.fn() }));
// Has its own query and its own tests; here it would only add a second useQuery call.
vi.mock("./AutomationHealth", () => ({ AutomationHealth: () => null }));

const TODAY = "2026-12-02";

const DASHBOARD: AdminDashboardData = {
  windowStart: "2026-11-03",
  requestCount: 12,
  averageLoanDays: 10 / 3,
  approvalRate: 0.75,
  averageReturnRating: 4.5,
  requestsPerDay: [
    { date: "2026-12-01", count: 4 },
    { date: TODAY, count: 2 },
  ],
  loansByCategory: [
    { category: "camping", count: 7 },
    { category: "garden", count: 5 },
  ],
  loansByStatus: LOAN_STATUSES.map((status) => ({
    status,
    count: status === "approved" ? 9 : 0,
  })),
  pendingCount: 2,
  activeCount: 3,
  overdueCount: 1,
  totals: {
    members: { count: 8, isCapped: false },
    listings: { count: 15, isCapped: false },
    loans: { count: 500, isCapped: true },
  },
  isTruncated: false,
};

const openSection = vi.fn();

// Numbers follow the viewer's locale, like the dates elsewhere in the app.
function formatDecimal(value: number) {
  return value.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

// Cards that open details are buttons named by their label and value.
function getStat(name: string) {
  return within(
    screen.queryByRole("group", { name }) ??
      screen.getByRole("button", { name: new RegExp(`^${name} `) }),
  );
}

// The dashboard and its detail dialog both read through useQuery.
function mockQueries() {
  vi.mocked(useQuery).mockImplementation(((query: FunctionReference<"query">) =>
    getFunctionName(query) === "admin:getDashboard"
      ? DASHBOARD
      : { loans: [], isTruncated: false }) as unknown as typeof useQuery);
}

describe("AdminDashboard", () => {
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
    openSection.mockReset();
    vi.mocked(useToday).mockReturnValue(TODAY);
  });

  it("shows a loading state while the summary loads", () => {
    vi.mocked(useQuery).mockReturnValue(undefined);
    render(<AdminDashboard onOpenSection={openSection} />);

    expect(screen.getByText(/loading the overview/i)).toBeInTheDocument();
  });

  it("waits for the local date before asking for the summary", () => {
    vi.mocked(useToday).mockReturnValue(null);
    vi.mocked(useQuery).mockReturnValue(undefined);
    render(<AdminDashboard onOpenSection={openSection} />);

    expect(vi.mocked(useQuery)).toHaveBeenLastCalledWith(expect.anything(), "skip");
  });

  it("asks for the summary with the admin's local date and time zone", () => {
    vi.mocked(useQuery).mockReturnValue(DASHBOARD);
    render(<AdminDashboard onOpenSection={openSection} />);

    expect(vi.mocked(useQuery)).toHaveBeenLastCalledWith(expect.anything(), {
      today: TODAY,
      timezoneOffsetMinutes: new Date().getTimezoneOffset(),
    });
  });

  it("shows the totals, with a plus sign when a total is capped", () => {
    vi.mocked(useQuery).mockReturnValue(DASHBOARD);
    render(<AdminDashboard onOpenSection={openSection} />);

    expect(getStat("Members").getByText("8")).toBeInTheDocument();
    expect(getStat("Listings").getByText("15")).toBeInTheDocument();
    expect(getStat("Loans").getByText("500+")).toBeInTheDocument();
  });

  it.each([
    ["Members", "members"],
    ["Listings", "listings"],
    ["Loans", "loans"],
  ])("opens the %s tab from its total", async (label, section) => {
    vi.mocked(useQuery).mockReturnValue(DASHBOARD);
    render(<AdminDashboard onOpenSection={openSection} />);

    const button = screen.getByRole("button", { name: new RegExp(`^${label} `) });
    expect(button).not.toHaveAttribute("aria-haspopup");
    await userEvent.click(button);

    expect(openSection).toHaveBeenCalledWith(section);
  });

  it("shows the headline numbers with their units", () => {
    vi.mocked(useQuery).mockReturnValue(DASHBOARD);
    render(<AdminDashboard onOpenSection={openSection} />);

    expect(getStat("Requests").getByText("12")).toBeInTheDocument();
    expect(getStat("Average loan").getByText(`${formatDecimal(10 / 3)} days`)).toBeInTheDocument();
    expect(getStat("Approval rate").getByText("75%")).toBeInTheDocument();
    expect(getStat("Return rating").getByText(`${formatDecimal(4.5)} / 5`)).toBeInTheDocument();
    expect(getStat("Pending requests").getByText("2")).toBeInTheDocument();
    expect(getStat("Active loans").getByText("3")).toBeInTheDocument();
    expect(getStat("Overdue loans").getByText("1")).toBeInTheDocument();
  });

  it("shows a dash instead of an average there is no data for", () => {
    vi.mocked(useQuery).mockReturnValue({
      ...DASHBOARD,
      averageLoanDays: null,
      approvalRate: null,
      averageReturnRating: null,
    });
    render(<AdminDashboard onOpenSection={openSection} />);

    expect(getStat("Average loan").getByText("—")).toBeInTheDocument();
    expect(getStat("Approval rate").getByText("—")).toBeInTheDocument();
    expect(getStat("Return rating").getByText("—")).toBeInTheDocument();
  });

  it("breaks loans down by category and status", () => {
    vi.mocked(useQuery).mockReturnValue(DASHBOARD);
    render(<AdminDashboard onOpenSection={openSection} />);

    const categories = within(screen.getByRole("list", { name: "Loans by category" }));
    expect(categories.getAllByRole("listitem")).toHaveLength(2);
    expect(categories.getByText("Camping")).toBeInTheDocument();
    const statuses = within(screen.getByRole("list", { name: "Loans by status" }));
    expect(statuses.getAllByRole("listitem")).toHaveLength(LOAN_STATUSES.length);
    expect(statuses.getByText("Approved")).toBeInTheDocument();
  });

  it("warns when the summary only covers the most recent loans", () => {
    vi.mocked(useQuery).mockReturnValue({ ...DASHBOARD, isTruncated: true });
    render(<AdminDashboard onOpenSection={openSection} />);

    expect(
      screen.getByText(new RegExp(`latest ${ADMIN_DASHBOARD_LOANS_LIMIT} loans`, "i")),
    ).toBeInTheDocument();
  });

  it.each([
    ["Pending requests", { kind: "pending" }],
    ["Active loans", { kind: "active" }],
    ["Overdue loans", { kind: "overdue" }],
  ])("opens the details behind the %s card", async (name, detail) => {
    mockQueries();
    render(<AdminDashboard onOpenSection={openSection} />);

    await userEvent.click(screen.getByRole("button", { name: new RegExp(`^${name} `) }));

    expect(screen.getByRole("dialog", { name })).toBeInTheDocument();
    expect(vi.mocked(useQuery)).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ detail }),
    );
  });

  it("opens a day's requests from the chart", async () => {
    mockQueries();
    render(<AdminDashboard onOpenSection={openSection} />);

    await userEvent.click(
      screen.getByRole("button", { name: `${formatLocalIsoDate("2026-12-01")}: 4 requests` }),
    );

    expect(
      screen.getByRole("dialog", { name: `Requests on ${formatLocalIsoDate("2026-12-01")}` }),
    ).toBeInTheDocument();
  });

  it("closes the details dialog", async () => {
    mockQueries();
    render(<AdminDashboard onOpenSection={openSection} />);
    await userEvent.click(screen.getByRole("button", { name: /^Active loans / }));

    await userEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
