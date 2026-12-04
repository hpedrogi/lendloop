import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LoanActivity, type LoanActivityItem } from "./LoanActivity";

const NOW = Date.UTC(2026, 11, 2, 12, 0);
const DAY = 24 * 60 * 60 * 1000;

vi.mock("@/lib/use-now", () => ({ useNow: () => NOW }));

const REMINDER: LoanActivityItem = {
  type: "overdue_reminder",
  status: "sent",
  notifiedStatus: null,
  at: NOW - 2 * DAY,
};
const FAILED_NOTICE: LoanActivityItem = {
  type: "request_notification",
  status: "failed",
  notifiedStatus: "approved",
  at: NOW - 5 * 60 * 1000,
};

describe("LoanActivity", () => {
  it("lists each automation event with how long ago it happened", () => {
    render(<LoanActivity activity={[REMINDER, FAILED_NOTICE]} />);

    const [reminder, notice] = within(
      screen.getByRole("list", { name: "Automation activity" }),
    ).getAllByRole("listitem");
    expect(reminder).toHaveTextContent("Overdue reminder sent 2 days ago");
    expect(notice).toHaveTextContent("Approval notice failed 5 minutes ago");
  });

  it("puts the exact moment in a machine-readable time element", () => {
    render(<LoanActivity activity={[REMINDER]} />);

    expect(screen.getByText("2 days ago").closest("time")).toHaveAttribute(
      "dateTime",
      new Date(REMINDER.at).toISOString(),
    );
  });

  it("renders nothing when there is no activity", () => {
    const { container } = render(<LoanActivity activity={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});
