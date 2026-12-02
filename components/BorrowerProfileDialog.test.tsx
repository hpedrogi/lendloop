import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { formatTimestampDate } from "@/lib/local-date";
import { BorrowerProfileDialog } from "./BorrowerProfileDialog";

vi.mock("convex/react", () => ({ useQuery: vi.fn() }));

type BorrowerProfile = FunctionReturnType<typeof api.loans.getBorrowerProfile>;

const LOAN_ID = "loan_pending" as Id<"loans">;
const PROFILE: BorrowerProfile = {
  name: "Ana Borrower",
  memberSince: new Date(2026, 0, 15, 12, 0).getTime(),
  isTrustedLender: false,
  recentLoans: [
    {
      toolCategory: "camping",
      startDate: "2026-11-01",
      endDate: "2026-11-03",
      status: "returned",
      rating: 5,
      comment: "Came back spotless.",
    },
    {
      toolCategory: null,
      startDate: "2026-10-01",
      endDate: "2026-10-02",
      status: "approved",
      rating: null,
      comment: null,
    },
    {
      toolCategory: "garden",
      startDate: "2026-09-01",
      endDate: "2026-09-02",
      status: "returned",
      rating: 4,
      comment: null,
    },
  ],
};

function renderDialog() {
  const onClose = vi.fn();
  render(<BorrowerProfileDialog loanId={LOAN_ID} borrowerName="Ana Borrower" onClose={onClose} />);
  return { onClose };
}

describe("BorrowerProfileDialog", () => {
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
  });

  it("asks for the profile of the borrower on this loan", () => {
    vi.mocked(useQuery).mockReturnValue(undefined);

    renderDialog();

    expect(vi.mocked(useQuery).mock.calls[0][1]).toEqual({ loanId: LOAN_ID });
    expect(screen.getByRole("dialog", { name: "Ana Borrower" })).toBeInTheDocument();
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it("shows when the borrower joined and a summary of their recent loans", () => {
    vi.mocked(useQuery).mockReturnValue(PROFILE);

    renderDialog();

    expect(screen.getByText(/member since/i)).toHaveTextContent(
      formatTimestampDate(PROFILE.memberSince),
    );
    expect(screen.getByText("2 returned · 1 in progress")).toBeInTheDocument();
    expect(screen.queryByText("Trusted Lender")).not.toBeInTheDocument();
  });

  it("lists each recent loan with its category, dates and status", () => {
    vi.mocked(useQuery).mockReturnValue(PROFILE);

    renderDialog();

    const items = within(screen.getByRole("list", { name: "Recent loans" })).getAllByRole(
      "listitem",
    );
    expect(items).toHaveLength(3);
    expect(within(items[0]).getByText("Camping")).toBeInTheDocument();
    expect(within(items[0]).getByText("Returned")).toBeInTheDocument();
    expect(within(items[0]).getAllByRole("time")[0]).toHaveAttribute("dateTime", "2026-11-01");
    expect(within(items[1]).getByText("Removed tool")).toBeInTheDocument();
  });

  it("shows the lender's rating and comment on returned loans", () => {
    vi.mocked(useQuery).mockReturnValue(PROFILE);

    renderDialog();

    const items = within(screen.getByRole("list", { name: "Recent loans" })).getAllByRole(
      "listitem",
    );
    expect(within(items[0]).getByRole("img", { name: "Rated 5 out of 5" })).toBeInTheDocument();
    expect(within(items[0]).getByText("Came back spotless.")).toBeInTheDocument();
    expect(within(items[1]).queryByRole("img")).not.toBeInTheDocument();
    expect(within(items[2]).getByRole("img", { name: "Rated 4 out of 5" })).toBeInTheDocument();
  });

  it("shows the average rating of the recent loans", () => {
    vi.mocked(useQuery).mockReturnValue(PROFILE);

    renderDialog();

    expect(screen.getByText("Average rating 4.5 / 5")).toBeInTheDocument();
  });

  it("shows the Trusted Lender badge for a trusted borrower", () => {
    vi.mocked(useQuery).mockReturnValue({ ...PROFILE, isTrustedLender: true });

    renderDialog();

    expect(screen.getByText("Trusted Lender")).toBeInTheDocument();
  });

  it("explains when there is no history yet", () => {
    vi.mocked(useQuery).mockReturnValue({ ...PROFILE, recentLoans: [] });

    renderDialog();

    expect(screen.getByText(/no loans yet/i)).toBeInTheDocument();
  });

  it("closes from the Close button", async () => {
    vi.mocked(useQuery).mockReturnValue(PROFILE);
    const { onClose } = renderDialog();

    await userEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(onClose).toHaveBeenCalled();
  });
});
