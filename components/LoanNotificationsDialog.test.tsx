import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useQuery } from "convex/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import { LOAN_AUTOMATION_LIMIT } from "@/convex/lib/constants";
import type { AutomationDetail } from "@/lib/automation-details";
import { LoanNotificationsDialog } from "./LoanNotificationsDialog";

vi.mock("convex/react", () => ({ useQuery: vi.fn() }));
vi.mock("@/lib/use-now", () => ({ useNow: () => null }));

const LOAN_ID = "loan_tent" as Id<"loans">;

const APPROVAL: AutomationDetail = {
  id: "event_1",
  loanId: LOAN_ID,
  type: "request_notification",
  outcome: "sent",
  at: new Date(2026, 11, 1).getTime(),
  notifiedStatus: "approved",
  recipientRole: "borrower",
  recipientName: "Mia Member",
  toolName: "Family tent",
  startDate: "2026-12-03",
  endDate: "2026-12-10",
  failure: null,
};

function renderDialog(data: { items: AutomationDetail[]; isTruncated: boolean } | undefined) {
  vi.mocked(useQuery).mockReturnValue(data);
  const onClose = vi.fn();
  render(<LoanNotificationsDialog loanId={LOAN_ID} toolName="Family tent" onClose={onClose} />);
  return { onClose };
}

describe("LoanNotificationsDialog", () => {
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

  it("asks for this loan's notifications", () => {
    renderDialog({ items: [], isTruncated: false });

    expect(vi.mocked(useQuery)).toHaveBeenLastCalledWith(expect.anything(), { loanId: LOAN_ID });
    expect(screen.getByRole("dialog", { name: "Notifications · Family tent" })).toBeInTheDocument();
  });

  it("shows a loading state", () => {
    renderDialog(undefined);

    expect(screen.getByText(/loading notifications/i)).toBeInTheDocument();
  });

  it("explains when there is nothing yet", () => {
    renderDialog({ items: [], isTruncated: false });

    expect(screen.getByText("No notifications for this loan yet.")).toBeInTheDocument();
  });

  it("lists every notification with its message and recipient", () => {
    renderDialog({
      items: [
        { ...APPROVAL, id: "event_2", type: "overdue_reminder", notifiedStatus: null },
        APPROVAL,
      ],
      isTruncated: false,
    });

    const items = within(screen.getByRole("list", { name: "Loan notifications" })).getAllByRole(
      "listitem",
    );
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Overdue reminder");
    expect(items[1]).toHaveTextContent("Approval notice");
    expect(items[1]).toHaveTextContent("Mia Member (borrower)");
  });

  it("warns when the history is cut short", () => {
    renderDialog({ items: [APPROVAL], isTruncated: true });

    expect(
      screen.getByText(`Showing the latest ${LOAN_AUTOMATION_LIMIT} only.`),
    ).toBeInTheDocument();
  });

  it("closes", async () => {
    const { onClose } = renderDialog({ items: [], isTruncated: false });

    await userEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(onClose).toHaveBeenCalled();
  });
});
