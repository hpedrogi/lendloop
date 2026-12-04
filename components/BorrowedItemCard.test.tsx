import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import { formatLocalIsoDate, formatTimestampDate } from "@/lib/local-date";
import { BorrowedItemCard } from "./BorrowedItemCard";
import type { MyRequest } from "./MyRequestsList";

const APPROVED_AT = new Date(2026, 10, 30, 14, 0).getTime();

const LOAN: MyRequest = {
  _id: "loan_drill" as Id<"loans">,
  requestedAt: new Date(2026, 10, 28, 9, 30).getTime(),
  approvedAt: APPROVED_AT,
  startDate: "2026-12-02",
  endDate: "2026-12-06",
  status: "approved",
  toolName: "Cordless drill",
  toolCategory: "power_tools",
  toolImageUrl: "https://example.test/drill.jpg",
  isLenderTrusted: false,
};

function renderCard(overrides: Partial<MyRequest> = {}, today = "2026-12-03") {
  render(<BorrowedItemCard item={{ ...LOAN, ...overrides }} today={today} />);
}

function getDates() {
  return within(screen.getByRole("list", { name: "Loan dates" }));
}

describe("BorrowedItemCard", () => {
  it("shows the tool with its photo and category", () => {
    renderCard();

    expect(screen.getByRole("heading", { name: "Cordless drill" })).toBeInTheDocument();
    expect(screen.getByText("Power tools")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Photo of Cordless drill" })).toBeInTheDocument();
  });

  it("says when the loan was approved, when it started and when it is due", () => {
    renderCard();

    const dates = getDates();
    expect(dates.getByText("Approved").closest("li")).toHaveTextContent(
      formatTimestampDate(APPROVED_AT),
    );
    expect(dates.getByText("Started").closest("li")).toHaveTextContent(
      formatLocalIsoDate("2026-12-02"),
    );
    expect(dates.getByText("Due").closest("li")).toHaveTextContent(
      formatLocalIsoDate("2026-12-06"),
    );
  });

  it("leaves out the approval date of a loan approved before it was recorded", () => {
    renderCard({ approvedAt: null });

    expect(getDates().queryByText("Approved")).not.toBeInTheDocument();
  });

  it("counts down the days left on a bar that starts full and empties", () => {
    renderCard();

    expect(screen.getByText("3 days left")).toBeInTheDocument();
    expect(screen.getByText("4 of 5 days remaining")).toBeInTheDocument();
    const bar = screen.getByRole("progressbar", { name: /time left/i });
    expect(bar).toHaveAttribute("aria-valuenow", "80");
    expect(bar).toHaveAttribute("aria-valuetext", "4 of 5 days remaining");
    expect(screen.getByTestId("time-left-fill")).toHaveStyle({ width: "80%" });
  });

  it("never shows the time left as a percentage", () => {
    renderCard();

    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });

  it.each([
    ["2026-12-05", "Due tomorrow", "2 of 5 days remaining"],
    ["2026-12-06", "Due today", "Last day of 5"],
  ])("on %s reads %s, in amber", (today, badge, countdown) => {
    renderCard({}, today);

    expect(screen.getByText(badge)).toBeInTheDocument();
    expect(screen.getByText(countdown)).toBeInTheDocument();
    expect(screen.getByTestId("time-left-fill")).toHaveClass("bg-in-use-fg");
  });

  it("makes an overdue loan explicit, with an empty red bar", () => {
    renderCard({}, "2026-12-08");

    expect(screen.getByText("Overdue by 2 days")).toBeInTheDocument();
    expect(screen.getByText("Time expired · 2 days overdue")).toBeInTheDocument();
    expect(screen.getByRole("article")).toHaveClass("border-error/40");
    const bar = screen.getByRole("progressbar", { name: /time left/i });
    expect(bar).toHaveAttribute("aria-valuenow", "0");
    expect(bar).toHaveClass("bg-error-container");
    expect(screen.getByTestId("time-left-fill")).toHaveStyle({ width: "0%" });
  });

  it("does not warn about a loan that is still on time", () => {
    renderCard();

    expect(screen.queryByText(/time expired/i)).not.toBeInTheDocument();
    expect(screen.getByRole("article")).not.toHaveClass("border-error/40");
  });

  it("shows an approved loan that has not started yet as upcoming", () => {
    renderCard({}, "2026-11-30");

    expect(screen.getByText("Starts in 2 days")).toBeInTheDocument();
    expect(getDates().getByText("Starts").closest("li")).toHaveTextContent(
      formatLocalIsoDate("2026-12-02"),
    );
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("shows the Trusted Lender badge when the lender is trusted", () => {
    renderCard({ isLenderTrusted: true });

    expect(screen.getByText("Trusted Lender")).toBeInTheDocument();
  });

  it("labels a loan whose tool no longer exists", () => {
    renderCard({ toolName: null, toolCategory: null, toolImageUrl: null });

    expect(screen.getByRole("heading", { name: "Removed tool" })).toBeInTheDocument();
  });
});
