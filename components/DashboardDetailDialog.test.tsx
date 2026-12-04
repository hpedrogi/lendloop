import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useQuery } from "convex/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import { ADMIN_LOANS_LIMIT } from "@/convex/lib/constants";
import { formatLocalIsoDate } from "@/lib/local-date";
import {
  DashboardDetailDialog,
  type DashboardDetail,
  type DashboardDetailData,
} from "./DashboardDetailDialog";

vi.mock("convex/react", () => ({ useQuery: vi.fn() }));

const TODAY = "2026-12-02";

const DATA: DashboardDetailData = {
  loans: [
    {
      _id: "loan_tent" as Id<"loans">,
      requestedAt: Date.parse("2026-11-28T12:00:00Z"),
      startDate: "2026-11-30",
      endDate: "2026-12-04",
      status: "approved",
      toolName: "Tent",
      toolCategory: "camping",
      toolImageUrl: null,
      borrowerName: "Ana",
      lenderName: "Bruno",
      activity: [],
    },
    {
      _id: "loan_drill" as Id<"loans">,
      requestedAt: Date.parse("2026-11-29T12:00:00Z"),
      startDate: "2026-12-01",
      endDate: "2026-12-03",
      status: "approved",
      toolName: null,
      toolCategory: null,
      toolImageUrl: null,
      borrowerName: null,
      lenderName: "Bruno",
      activity: [],
    },
  ],
  isTruncated: false,
};

function renderDialog(detail: DashboardDetail = { kind: "active" }) {
  const onClose = vi.fn();
  render(<DashboardDetailDialog detail={detail} today={TODAY} onClose={onClose} />);
  return { onClose };
}

describe("DashboardDetailDialog", () => {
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

  it("asks for the loans behind the card with the admin's date and time zone", () => {
    vi.mocked(useQuery).mockReturnValue(undefined);

    renderDialog({ kind: "requested_on", date: "2026-12-01" });

    expect(vi.mocked(useQuery)).toHaveBeenLastCalledWith(expect.anything(), {
      today: TODAY,
      timezoneOffsetMinutes: new Date().getTimezoneOffset(),
      detail: { kind: "requested_on", date: "2026-12-01" },
    });
  });

  it("shows a loading state while the loans load", () => {
    vi.mocked(useQuery).mockReturnValue(undefined);

    renderDialog();

    expect(screen.getByText(/loading loans/i)).toBeInTheDocument();
  });

  it("titles the dialog after the card and lists one row per loan", () => {
    vi.mocked(useQuery).mockReturnValue(DATA);

    renderDialog({ kind: "active" });

    const dialog = screen.getByRole("dialog", { name: "Active loans" });
    const rows = within(within(dialog).getByRole("list")).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText("Tent")).toBeInTheDocument();
    expect(rows[0]).toHaveTextContent("Ana borrowing from Bruno");
    expect(within(rows[1]).getByText("Removed tool")).toBeInTheDocument();
  });

  it("titles a day's requests with the formatted date", () => {
    vi.mocked(useQuery).mockReturnValue(DATA);

    renderDialog({ kind: "requested_on", date: "2026-12-01" });

    expect(
      screen.getByRole("dialog", { name: `Requests on ${formatLocalIsoDate("2026-12-01")}` }),
    ).toBeInTheDocument();
  });

  it("says so when there is nothing to show", () => {
    vi.mocked(useQuery).mockReturnValue({ loans: [], isTruncated: false });

    renderDialog({ kind: "overdue" });

    expect(screen.getByText(/no overdue loans/i)).toBeInTheDocument();
  });

  it("warns when only the first loans are listed", () => {
    vi.mocked(useQuery).mockReturnValue({ ...DATA, isTruncated: true });

    renderDialog();

    expect(
      screen.getByText(new RegExp(`first ${ADMIN_LOANS_LIMIT} loans`, "i")),
    ).toBeInTheDocument();
  });

  it("closes from the Close button", async () => {
    vi.mocked(useQuery).mockReturnValue(DATA);
    const { onClose } = renderDialog();

    await userEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(onClose).toHaveBeenCalledOnce();
  });
});
