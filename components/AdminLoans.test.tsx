import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useQuery } from "convex/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import { formatLocalIsoDate } from "@/lib/local-date";
import type { AdminLoan } from "@/lib/admin-filters";
import { AdminLoans } from "./AdminLoans";

vi.mock("convex/react", () => ({ useQuery: vi.fn() }));

const LOAN: AdminLoan = {
  _id: "loan_tent" as Id<"loans">,
  requestedAt: new Date(2026, 10, 28).getTime(),
  startDate: "2026-12-10",
  endDate: "2026-12-12",
  status: "approved",
  toolName: "Family tent",
  toolCategory: "camping",
  toolImageUrl: null,
  borrowerName: "Ana Borrower",
  lenderName: "Mia Member",
  activity: [],
};
const ORPHAN: AdminLoan = {
  ...LOAN,
  _id: "loan_orphan" as Id<"loans">,
  status: "returned",
  toolName: null,
  toolCategory: null,
  borrowerName: null,
};

// The dialog has its own query and suite; here it only shows which loan it opened for.
vi.mock("./LoanNotificationsDialog", () => ({
  LoanNotificationsDialog: ({ loanId }: { loanId: string }) => <p>Notifications of {loanId}</p>,
}));

describe("AdminLoans", () => {
  beforeEach(() => {
    vi.mocked(useQuery).mockReset();
  });

  it("shows a loading state", () => {
    vi.mocked(useQuery).mockReturnValue(undefined);
    render(<AdminLoans />);

    expect(screen.getByText(/loading loans/i)).toBeInTheDocument();
  });

  it("shows an empty state", () => {
    vi.mocked(useQuery).mockReturnValue([]);
    render(<AdminLoans />);

    expect(screen.getByText(/no loans yet/i)).toBeInTheDocument();
  });

  it("lists loans with tool, members, dates and status", () => {
    vi.mocked(useQuery).mockReturnValue([LOAN, ORPHAN]);
    render(<AdminLoans />);

    const [loanRow, orphanRow] = screen.getAllByRole("listitem");
    expect(within(loanRow).getByRole("heading", { name: "Family tent" })).toBeInTheDocument();
    expect(within(loanRow).getByText(/Ana Borrower/)).toBeInTheDocument();
    expect(within(loanRow).getByText(/Mia Member/)).toBeInTheDocument();
    expect(within(loanRow).getByText(formatLocalIsoDate("2026-12-10"))).toBeInTheDocument();
    expect(within(loanRow).getByText("Approved")).toBeInTheDocument();
    expect(within(orphanRow).getByRole("heading", { name: "Removed tool" })).toBeInTheDocument();
    expect(within(orphanRow).getByText(/a former member/)).toBeInTheDocument();
  });

  it("sums up the latest notification and opens the loan's full history from it", async () => {
    vi.mocked(useQuery).mockReturnValue([
      {
        ...LOAN,
        activity: [
          { type: "overdue_reminder", status: "failed", notifiedStatus: null, at: Date.now() },
          { type: "request_notification", status: "sent", notifiedStatus: "approved", at: 0 },
        ],
      },
    ]);
    render(<AdminLoans />);

    const button = screen.getByRole("button", { name: /Overdue reminder failed/ });
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    expect(screen.queryByText(/Approval notice/)).not.toBeInTheDocument();
    await userEvent.click(button);

    expect(screen.getByText("Notifications of loan_tent")).toBeInTheDocument();
  });

  it("says so when a loan has no notifications yet", () => {
    vi.mocked(useQuery).mockReturnValue([LOAN]);
    render(<AdminLoans />);

    expect(screen.getByText("No notifications yet")).toBeInTheDocument();
  });

  it("asks for all loans by default and filters by the chosen status", async () => {
    vi.mocked(useQuery).mockReturnValue([LOAN]);
    render(<AdminLoans />);

    expect(vi.mocked(useQuery)).toHaveBeenLastCalledWith(expect.anything(), {});
    await userEvent.selectOptions(screen.getByLabelText("Status"), "Pending");

    expect(vi.mocked(useQuery)).toHaveBeenLastCalledWith(expect.anything(), {
      status: "requested",
    });
  });

  it("searches loans by tool, borrower or lender", async () => {
    vi.mocked(useQuery).mockReturnValue([LOAN, ORPHAN]);
    render(<AdminLoans />);

    await userEvent.type(screen.getByLabelText("Search by tool or member"), "ana");

    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Family tent" })).toBeInTheDocument();
    expect(screen.getByText("Showing 1 of 2 loans")).toBeInTheDocument();
  });

  it("explains when no loan matches and clears search and status together", async () => {
    vi.mocked(useQuery).mockReturnValue([LOAN]);
    render(<AdminLoans />);
    await userEvent.selectOptions(screen.getByLabelText("Status"), "Pending");
    await userEvent.type(screen.getByLabelText("Search by tool or member"), "nobody");

    expect(screen.getByText(/no loans match these filters/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));

    expect(screen.getByLabelText("Search by tool or member")).toHaveValue("");
    expect(vi.mocked(useQuery)).toHaveBeenLastCalledWith(expect.anything(), {});
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });
});
