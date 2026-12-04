import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { LoanActivity } from "@/convex/lib/activity";
import { LatestNotification } from "./LatestNotification";

const NOW = Date.UTC(2026, 11, 3, 12);
vi.mock("@/lib/use-now", () => ({ useNow: () => NOW }));

const HOUR_MS = 60 * 60 * 1000;

const REMINDER: LoanActivity = {
  type: "overdue_reminder",
  status: "sent",
  notifiedStatus: null,
  at: NOW - 21 * HOUR_MS,
};
const NOTICE: LoanActivity = {
  type: "request_notification",
  status: "sent",
  notifiedStatus: "approved",
  at: NOW - 3 * 24 * HOUR_MS,
};

describe("LatestNotification", () => {
  it("renders nothing when there is no activity", () => {
    const { container } = render(<LatestNotification activity={[]} />);

    expect(container).toBeEmptyDOMElement();
  });

  it("shows only the newest event, with its details in the tooltip", () => {
    render(<LatestNotification activity={[REMINDER, NOTICE]} />);

    expect(screen.getByText("Reminder sent")).toBeInTheDocument();
    expect(screen.getByText(/overdue reminder sent/i)).toHaveTextContent(
      "Overdue reminder sent 21 hours ago",
    );
    expect(screen.queryByText(/approval notice/i)).not.toBeInTheDocument();
  });

  it("calls a sent status notification Notified", () => {
    render(<LatestNotification activity={[NOTICE]} />);

    expect(screen.getByText("Notified")).toBeInTheDocument();
    expect(screen.getByText(/approval notice sent/i)).toHaveTextContent(
      "Approval notice sent 3 days ago",
    );
  });

  it("spells out a failure", () => {
    render(<LatestNotification activity={[{ ...REMINDER, status: "failed" }]} />);

    expect(screen.getByText("Reminder failed")).toBeInTheDocument();
  });

  it("can be focused so keyboard users reach the tooltip", () => {
    render(<LatestNotification activity={[REMINDER]} />);

    expect(screen.getByText("Reminder sent").parentElement).toHaveAttribute("tabindex", "0");
  });
});
