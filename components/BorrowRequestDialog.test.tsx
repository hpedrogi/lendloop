import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import { formatLocalIsoDate } from "@/lib/local-date";
import type { CatalogTool } from "@/lib/tool-filters";
import { BorrowRequestDialog } from "./BorrowRequestDialog";

vi.mock("convex/react", () => ({ useMutation: vi.fn(), useQuery: vi.fn() }));

const TOOL: CatalogTool = {
  _id: "tool_1" as Id<"tools">,
  name: "Cordless drill",
  category: "power_tools",
  condition: "good",
  description: "18V with two batteries.",
  isAvailable: true,
  isOwnTool: false,
  isOwnerTrusted: false,
};
const TODAY = "2026-11-26";
const BOOKED_RANGES = [{ startDate: "2026-12-10", endDate: "2026-12-12" }];
const requestLoan = vi.fn();

// DayPicker names each day button with its full date, e.g. "Saturday, December 5th, 2026".
function dayButton(day: string) {
  return screen.getByRole("button", { name: new RegExp(`December ${day}, 2026`) });
}

function renderDialog() {
  const onClose = vi.fn();
  const onSuccess = vi.fn();
  render(
    <BorrowRequestDialog
      tool={TOOL}
      today={TODAY}
      initialRange={{ startDate: "2026-12-01", endDate: "2026-12-03" }}
      onClose={onClose}
      onSuccess={onSuccess}
    />,
  );
  return { onClose, onSuccess };
}

describe("BorrowRequestDialog", () => {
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
    requestLoan.mockReset();
    vi.mocked(useMutation).mockReturnValue(
      requestLoan as unknown as ReturnType<typeof useMutation>,
    );
    vi.mocked(useQuery).mockReturnValue(BOOKED_RANGES);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens with the tool name and the pre-filled range", () => {
    renderDialog();

    expect(screen.getByRole("dialog", { name: "Borrow Cordless drill" })).toBeInTheDocument();
    expect(screen.getByText(formatLocalIsoDate("2026-12-01"))).toBeInTheDocument();
    expect(screen.getByText(formatLocalIsoDate("2026-12-03"))).toBeInTheDocument();
  });

  it("asks for the booked ranges of this tool from today on", () => {
    renderDialog();

    expect(vi.mocked(useQuery)).toHaveBeenCalledWith(expect.anything(), {
      toolId: TOOL._id,
      from: TODAY,
    });
  });

  it("marks booked days as booked and blocks them", () => {
    renderDialog();

    for (const day of ["10th", "11th", "12th"]) {
      const button = dayButton(day);
      expect(button).toHaveAccessibleName(expect.stringContaining("already booked"));
      expect(button).toBeDisabled();
    }
    expect(dayButton("13th")).toBeEnabled();
  });

  it("sends the request and reports success", async () => {
    requestLoan.mockResolvedValue("loan_1");
    const { onSuccess } = renderDialog();

    await userEvent.click(screen.getByRole("button", { name: "Send request" }));

    expect(requestLoan).toHaveBeenCalledWith({
      toolId: TOOL._id,
      startDate: "2026-12-01",
      endDate: "2026-12-03",
    });
    expect(onSuccess).toHaveBeenCalledWith(TOOL);
  });

  it("sends the range picked on the calendar", async () => {
    requestLoan.mockResolvedValue("loan_1");
    renderDialog();

    await userEvent.click(dayButton("5th"));
    await userEvent.click(dayButton("7th"));
    await userEvent.click(screen.getByRole("button", { name: "Send request" }));

    expect(requestLoan).toHaveBeenCalledWith({
      toolId: TOOL._id,
      startDate: "2026-12-05",
      endDate: "2026-12-07",
    });
  });

  it("asks for an end date when only the start was picked", async () => {
    renderDialog();

    await userEvent.click(dayButton("5th"));
    await userEvent.click(screen.getByRole("button", { name: "Send request" }));

    expect(requestLoan).not.toHaveBeenCalled();
    expect(screen.getByRole("group", { name: "Choose your dates" })).toHaveAccessibleDescription(
      "Choose an end date.",
    );
  });

  it("shows a friendly message when the dates are already booked", async () => {
    requestLoan.mockRejectedValue(new ConvexError({ code: "DATE_CONFLICT" }));
    const { onSuccess } = renderDialog();

    await userEvent.click(screen.getByRole("button", { name: "Send request" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This tool is already booked for some of those dates. Try another range.",
    );
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("logs a known rejection as a warning, not an error", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    requestLoan.mockRejectedValue(new ConvexError({ code: "DATE_CONFLICT" }));
    renderDialog();

    await userEvent.click(screen.getByRole("button", { name: "Send request" }));
    await screen.findByRole("alert");

    expect(warn).toHaveBeenCalledWith(
      JSON.stringify({ event: "loan_request_failed", code: "DATE_CONFLICT" }),
    );
    expect(error).not.toHaveBeenCalled();
  });

  it("logs an unexpected failure as an error and shows the generic message", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    requestLoan.mockRejectedValue(new Error("network down"));
    renderDialog();

    await userEvent.click(screen.getByRole("button", { name: "Send request" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Something went wrong. Please try again.",
    );
    expect(error).toHaveBeenCalledWith(
      JSON.stringify({ event: "loan_request_failed", code: null }),
    );
  });

  it("closes when Cancel is pressed", async () => {
    const { onClose } = renderDialog();

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
