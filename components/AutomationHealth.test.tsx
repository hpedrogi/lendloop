import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useQuery } from "convex/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import { AUTOMATION_HEALTH_ROWS_LIMIT } from "@/convex/lib/constants";
import { useNow } from "@/lib/use-now";
import { AutomationHealth, type AutomationHealthData } from "./AutomationHealth";

vi.mock("convex/react", () => ({ useQuery: vi.fn() }));
vi.mock("@/lib/use-now", () => ({ useNow: vi.fn() }));
// The dialog has its own query and tests; here it only needs to show which card opened it.
vi.mock("./AutomationDetailDialog", () => ({
  AutomationDetailDialog: ({ kind }: { kind: string }) => <p>Details for {kind}</p>,
}));

const TODAY = "2026-12-02";
const NOW = new Date("2026-12-02T12:00:00Z").getTime();
const HOUR_MS = 60 * 60 * 1000;

const HEALTHY: AutomationHealthData = {
  deliveredCount: 14,
  queuedCount: 0,
  failedCount: 0,
  failedAttemptCount: 0,
  remindersSentToday: 3,
  remindersDueTomorrow: 5,
  recentFailures: [],
  isTruncated: false,
};

const FAILURE = {
  _id: "failure_1" as Id<"automationFailures">,
  failedAt: NOW - 2 * HOUR_MS,
  type: "request_notification",
  attempt: 1,
  reason: "http_error",
  httpStatus: 503,
  willRetry: true,
  toolName: "Family tent",
} as const;

function renderHealth(data: AutomationHealthData | undefined) {
  vi.mocked(useQuery).mockReturnValue(data);
  render(<AutomationHealth today={TODAY} windowLabel="Last 30 days" />);
}

// Every card is a button named by its label and value.
function getStat(name: string) {
  return within(screen.getByRole("button", { name: new RegExp(`^${name} \\d`) }));
}

describe("AutomationHealth", () => {
  beforeEach(() => {
    vi.mocked(useQuery).mockReset();
    vi.mocked(useNow).mockReturnValue(NOW);
  });

  it("shows a loading state while the numbers load", () => {
    renderHealth(undefined);

    expect(screen.getByText(/loading automation health/i)).toBeInTheDocument();
  });

  it("asks for the numbers with the admin's local date and time zone", () => {
    renderHealth(HEALTHY);

    expect(vi.mocked(useQuery)).toHaveBeenLastCalledWith(expect.anything(), {
      today: TODAY,
      timezoneOffsetMinutes: new Date().getTimezoneOffset(),
    });
  });

  it("shows delivery and reminder counts", () => {
    renderHealth({ ...HEALTHY, queuedCount: 1, failedCount: 2, failedAttemptCount: 4 });

    expect(getStat("Delivered").getByText("14")).toBeInTheDocument();
    expect(getStat("Queued").getByText("1")).toBeInTheDocument();
    expect(getStat("Failed").getByText("2")).toBeInTheDocument();
    expect(getStat("Failed attempts").getByText("4")).toBeInTheDocument();
    expect(getStat("Reminders today").getByText("3")).toBeInTheDocument();
    expect(getStat("Reminders tomorrow").getByText("5")).toBeInTheDocument();
  });

  it.each([
    ["Healthy", HEALTHY],
    ["Recovered", { ...HEALTHY, failedAttemptCount: 1 }],
    ["Retrying", { ...HEALTHY, failedAttemptCount: 1, queuedCount: 1 }],
    ["Needs attention", { ...HEALTHY, failedAttemptCount: 3, queuedCount: 1, failedCount: 1 }],
  ])("sums the state up as %s", (label, data) => {
    renderHealth(data);

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it.each([
    ["Delivered", "delivered"],
    ["Queued", "queued"],
    ["Failed", "failed"],
    ["Failed attempts", "failed_attempts"],
    ["Reminders today", "reminders_today"],
    ["Reminders tomorrow", "reminders_tomorrow"],
  ])("opens the details behind the %s card", async (label, kind) => {
    renderHealth(HEALTHY);

    await userEvent.click(screen.getByRole("button", { name: new RegExp(`^${label} \\d`) }));

    expect(screen.getByText(`Details for ${kind}`)).toBeInTheDocument();
  });

  it("says so when there are no errors", () => {
    renderHealth(HEALTHY);

    expect(screen.getByText(/no errors recorded/i)).toBeInTheDocument();
  });

  it("lists each failed attempt with its cause, tool and how long ago", () => {
    renderHealth({
      ...HEALTHY,
      failedAttemptCount: 2,
      recentFailures: [
        FAILURE,
        {
          ...FAILURE,
          _id: "failure_2" as Id<"automationFailures">,
          type: "overdue_reminder",
          reason: "reported_by_n8n",
          httpStatus: null,
          willRetry: false,
          toolName: null,
        },
      ],
    });

    const [first, second] = within(
      screen.getByRole("list", { name: "Failed automation attempts" }),
    ).getAllByRole("listitem");
    expect(first).toHaveTextContent("Request notification · attempt 1 · retrying");
    expect(first).toHaveTextContent("HTTP 503 · Family tent");
    expect(first).toHaveTextContent("2 hours ago");
    expect(second).toHaveTextContent("Overdue reminder · attempt 1 · not retried");
    expect(second).toHaveTextContent("Reported by n8n · Removed tool");
  });

  it("warns when the numbers only cover the most recent records", () => {
    renderHealth({ ...HEALTHY, isTruncated: true });

    expect(
      screen.getByText(new RegExp(`latest ${AUTOMATION_HEALTH_ROWS_LIMIT} records`, "i")),
    ).toBeInTheDocument();
  });
});
