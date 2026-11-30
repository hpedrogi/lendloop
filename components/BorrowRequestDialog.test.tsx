import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import type { CatalogTool } from "@/lib/tool-filters";
import { BorrowRequestDialog } from "./BorrowRequestDialog";

vi.mock("convex/react", () => ({ useMutation: vi.fn() }));

const TOOL: CatalogTool = {
  _id: "tool_1" as Id<"tools">,
  name: "Cordless drill",
  category: "power_tools",
  condition: "good",
  description: "18V with two batteries.",
  isAvailable: true,
  isOwnTool: false,
};
const TODAY = "2026-11-26";
const requestLoan = vi.fn();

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
  });

  it("opens with the tool name and the pre-filled range", () => {
    renderDialog();

    expect(screen.getByRole("dialog", { name: "Borrow Cordless drill" })).toBeInTheDocument();
    expect(screen.getByLabelText("Start date")).toHaveValue("2026-12-01");
    expect(screen.getByLabelText("End date")).toHaveValue("2026-12-03");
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

  it("blocks an end date before the start date", async () => {
    renderDialog();
    const endDate = screen.getByLabelText("End date");

    await userEvent.clear(endDate);
    await userEvent.type(endDate, "2026-11-30");
    await userEvent.click(screen.getByRole("button", { name: "Send request" }));

    expect(requestLoan).not.toHaveBeenCalled();
    expect(endDate).toHaveAccessibleDescription("The end date must be on or after the start date.");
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

  it("closes when Cancel is pressed", async () => {
    const { onClose } = renderDialog();

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
