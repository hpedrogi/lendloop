import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useQuery } from "convex/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import { AUTOMATION_DETAILS_LIMIT } from "@/convex/lib/constants";
import type { AutomationDetail } from "@/lib/automation-details";
import { formatLocalIsoDate } from "@/lib/local-date";
import { useNow } from "@/lib/use-now";
import { AutomationDetailDialog } from "./AutomationDetailDialog";

vi.mock("convex/react", () => ({ useQuery: vi.fn() }));
vi.mock("@/lib/use-now", () => ({ useNow: vi.fn() }));

const TODAY = "2026-12-02";
const NOW = new Date("2026-12-02T12:00:00Z").getTime();
const HOUR_MS = 60 * 60 * 1000;

const APPROVAL: AutomationDetail = {
  id: "event_1",
  loanId: "loan_1" as Id<"loans">,
  type: "request_notification",
  outcome: "sent",
  at: NOW - 3 * HOUR_MS,
  notifiedStatus: "approved",
  recipientRole: "borrower",
  recipientName: "Mia Member",
  toolName: "Family tent",
  startDate: "2026-12-03",
  endDate: "2026-12-10",
  failure: null,
};

function renderDialog(
  items: AutomationDetail[] | undefined,
  { kind = "delivered", isTruncated = false } = {},
) {
  vi.mocked(useQuery).mockReturnValue(items === undefined ? undefined : { items, isTruncated });
  const onClose = vi.fn();
  render(
    <AutomationDetailDialog
      kind={kind as Parameters<typeof AutomationDetailDialog>[0]["kind"]}
      today={TODAY}
      onClose={onClose}
    />,
  );
  return { onClose };
}

describe("AutomationDetailDialog", () => {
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
    vi.mocked(useNow).mockReturnValue(NOW);
  });

  it("asks for the rows behind the card with the admin's local date", () => {
    renderDialog([], { kind: "queued" });

    expect(vi.mocked(useQuery)).toHaveBeenLastCalledWith(expect.anything(), {
      today: TODAY,
      timezoneOffsetMinutes: new Date().getTimezoneOffset(),
      kind: "queued",
    });
    expect(screen.getByRole("dialog", { name: "Queued for a retry" })).toBeInTheDocument();
  });

  it("shows a loading state", () => {
    renderDialog(undefined);
    expect(screen.getByText(/loading details/i)).toBeInTheDocument();
  });

  it("explains an empty list", () => {
    renderDialog([], { kind: "reminders_tomorrow" });

    expect(screen.getByText("No reminders are due tomorrow.")).toBeInTheDocument();
  });

  it("describes the message, recipient, trigger, loan and when it happened", () => {
    renderDialog([APPROVAL]);

    const [item] = within(screen.getByRole("list", { name: "Delivered" })).getAllByRole("listitem");
    expect(within(item).getByRole("heading", { name: "Approval notice" })).toBeInTheDocument();
    expect(item).toHaveTextContent("Mia Member (borrower)");
    expect(item).toHaveTextContent("Request approved by the lender");
    expect(item).toHaveTextContent(
      `Family tent · ${formatLocalIsoDate("2026-12-03")} – ${formatLocalIsoDate("2026-12-10")}`,
    );
    expect(item).toHaveTextContent("Sent");
    expect(item).toHaveTextContent("3 hours ago");
  });

  it("shows the error behind a failed attempt and a scheduled reminder's next run", () => {
    renderDialog([
      {
        ...APPROVAL,
        id: "failure_1",
        outcome: "queued",
        recipientName: null,
        toolName: null,
        startDate: null,
        endDate: null,
        failure: { attempt: 1, reason: "http_error", httpStatus: 503, willRetry: true },
      },
      {
        ...APPROVAL,
        id: "reminder_1",
        type: "loan_started_reminder",
        outcome: "scheduled",
        notifiedStatus: null,
        at: null,
      },
    ]);

    const [queued, scheduled] = screen.getAllByRole("listitem");
    expect(queued).toHaveTextContent("Attempt 1 · HTTP 503 · will retry");
    expect(queued).toHaveTextContent("a former member");
    expect(queued).toHaveTextContent("Removed tool");
    expect(queued).toHaveTextContent("Retrying");
    expect(scheduled).toHaveTextContent("Loan start reminder");
    expect(scheduled).toHaveTextContent("Daily run · the loan starts");
    expect(scheduled).toHaveTextContent("Next run");
  });

  it("warns when the list is cut short", () => {
    renderDialog([APPROVAL], { isTruncated: true });

    expect(
      screen.getByText(`Showing the latest ${AUTOMATION_DETAILS_LIMIT} only.`),
    ).toBeInTheDocument();
  });

  it("closes", async () => {
    const { onClose } = renderDialog([]);

    await userEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(onClose).toHaveBeenCalled();
  });
});
