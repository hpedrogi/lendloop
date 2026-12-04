import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import { formatLocalIsoDate } from "@/lib/local-date";
import { LentItemCard, type LentItem } from "./LentItemCard";

const NOW = Date.UTC(2026, 11, 3, 12, 0);
const DAY = 24 * 60 * 60 * 1000;

vi.mock("@/lib/use-now", () => ({ useNow: () => NOW }));

const ITEM: LentItem = {
  _id: "loan_wheelbarrow" as Id<"loans">,
  startDate: "2026-12-02",
  endDate: "2026-12-06",
  toolName: "Wheelbarrow",
  toolCategory: "garden",
  toolImageUrl: null,
  borrowerName: "Sam",
  lifecycle: [
    { step: "request_received", status: "sent", at: NOW - 4 * DAY, scheduledFor: null },
    { step: "request_approved", status: "failed", at: NOW - 3 * DAY, scheduledFor: null },
    { step: "loan_started", status: "sent", at: NOW - 2 * DAY, scheduledFor: "2026-12-02" },
    { step: "due_soon_reminder", status: "pending", at: null, scheduledFor: "2026-12-05" },
    { step: "overdue_reminder", status: "pending", at: null, scheduledFor: "2026-12-08" },
  ],
};

function renderCard(overrides: Partial<LentItem> = {}, today = "2026-12-03") {
  const onReturn = vi.fn();
  render(<LentItemCard item={{ ...ITEM, ...overrides }} today={today} onReturn={onReturn} />);
  return { onReturn };
}

function getSteps() {
  return within(screen.getByRole("list", { name: "Notification lifecycle" })).getAllByRole(
    "listitem",
  );
}

describe("LentItemCard", () => {
  it("shows the tool's cover photo", () => {
    renderCard({ toolImageUrl: "https://example.test/wheelbarrow.jpg" });

    expect(screen.getByRole("img", { name: "Photo of Wheelbarrow" })).toBeInTheDocument();
  });

  it("shows the tool, who has it and when it is due", () => {
    renderCard();

    expect(screen.getByRole("heading", { name: "Wheelbarrow" })).toBeInTheDocument();
    expect(screen.getByText(/Sam/)).toBeInTheDocument();
    // Once as the badge, once at the end of the progress bar.
    expect(screen.getAllByText(`Due ${formatLocalIsoDate("2026-12-06")}`)).toHaveLength(2);
  });

  it("shows how much of the loan has passed", () => {
    renderCard();

    expect(screen.getByRole("progressbar", { name: /loan period/i })).toHaveAttribute(
      "aria-valuenow",
      "25",
    );
  });

  it("lists the five lifecycle steps with what was sent and what was not", () => {
    renderCard();

    const steps = getSteps();
    expect(steps).toHaveLength(5);
    expect(steps[0]).toHaveTextContent("Request received");
    expect(steps[0]).toHaveTextContent("Sent");
    expect(steps[1]).toHaveTextContent("Request approved");
    expect(steps[1]).toHaveTextContent("Failed");
    expect(steps[2]).toHaveTextContent("Loan started");
    expect(steps[2]).toHaveTextContent("Sent");
    expect(steps[3]).toHaveTextContent("1 day left reminder");
    expect(steps[3]).toHaveTextContent(`Scheduled ${formatLocalIsoDate("2026-12-05")}`);
    expect(steps[4]).toHaveTextContent("Overdue reminder");
    expect(steps[4]).toHaveTextContent(`Scheduled ${formatLocalIsoDate("2026-12-08")}`);
  });

  it("says when the last notification went out", () => {
    renderCard();

    // Only delivered notices count: the start reminder is the latest one sent.
    expect(screen.getByText("2 days ago").closest("p")).toHaveTextContent(
      "Last notified 2 days ago",
    );
  });

  it("shows the next date of a repeating overdue reminder that was sent", () => {
    renderCard(
      {
        lifecycle: [
          ...ITEM.lifecycle.slice(0, 4),
          { step: "overdue_reminder", status: "sent", at: NOW, scheduledFor: "2026-12-10" },
        ],
      },
      "2026-12-08",
    );

    expect(getSteps()[4]).toHaveTextContent(`Next ${formatLocalIsoDate("2026-12-10")}`);
  });

  it.each([
    ["2026-12-03", "On track"],
    ["2026-12-05", "Due soon"],
    ["2026-12-07", "Overdue"],
  ])("on %s reads %s", (today, standing) => {
    renderCard({}, today);

    expect(screen.getByText(standing)).toBeInTheDocument();
  });

  it("asks to mark the loan as returned", async () => {
    const { onReturn } = renderCard();

    await userEvent.click(screen.getByRole("button", { name: "Mark Wheelbarrow returned" }));

    expect(onReturn).toHaveBeenCalledWith(expect.objectContaining({ _id: ITEM._id }));
  });
});
