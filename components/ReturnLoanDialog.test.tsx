import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import { ReturnLoanDialog } from "./ReturnLoanDialog";

vi.mock("convex/react", () => ({ useMutation: vi.fn() }));

const LOAN_ID = "loan_approved" as Id<"loans">;
const markLoanReturned = vi.fn();

function renderDialog() {
  const onClose = vi.fn();
  const onReturned = vi.fn();
  render(
    <ReturnLoanDialog
      loanId={LOAN_ID}
      toolName="Family tent"
      borrowerName="Ana Borrower"
      onClose={onClose}
      onReturned={onReturned}
    />,
  );
  return { onClose, onReturned };
}

describe("ReturnLoanDialog", () => {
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
    markLoanReturned.mockReset();
    markLoanReturned.mockResolvedValue(null);
    vi.mocked(useMutation).mockReturnValue(
      markLoanReturned as unknown as ReturnType<typeof useMutation>,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("names the tool and who is returning it", () => {
    renderDialog();

    expect(
      screen.getByRole("dialog", { name: "Mark Family tent as returned" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/ana borrower/i)).toBeInTheDocument();
  });

  it("requires a rating before saving", async () => {
    renderDialog();

    await userEvent.click(screen.getByRole("button", { name: "Save and mark as returned" }));

    expect(screen.getByText("Choose a rating.")).toBeInTheDocument();
    expect(markLoanReturned).not.toHaveBeenCalled();
  });

  it("saves the rating and the trimmed comment, then reports it", async () => {
    const { onReturned } = renderDialog();

    await userEvent.click(screen.getByRole("radio", { name: "4 stars" }));
    await userEvent.type(screen.getByLabelText(/comment/i), "  Came back clean.  ");
    await userEvent.click(screen.getByRole("button", { name: "Save and mark as returned" }));

    expect(markLoanReturned).toHaveBeenCalledWith({
      loanId: LOAN_ID,
      rating: 4,
      comment: "Came back clean.",
    });
    expect(onReturned).toHaveBeenCalledWith("Family tent");
  });

  it("sends no comment when it is left blank", async () => {
    renderDialog();

    await userEvent.click(screen.getByRole("radio", { name: "5 stars" }));
    await userEvent.click(screen.getByRole("button", { name: "Save and mark as returned" }));

    expect(markLoanReturned).toHaveBeenCalledWith({ loanId: LOAN_ID, rating: 5 });
  });

  it("shows a friendly message when saving fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    markLoanReturned.mockRejectedValue(new ConvexError({ code: "INVALID_TRANSITION" }));
    const { onReturned } = renderDialog();

    await userEvent.click(screen.getByRole("radio", { name: "3 stars" }));
    await userEvent.click(screen.getByRole("button", { name: "Save and mark as returned" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/already changed/i);
    expect(onReturned).not.toHaveBeenCalled();
  });

  it("closes from Cancel without saving", async () => {
    const { onClose } = renderDialog();

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onClose).toHaveBeenCalled();
    expect(markLoanReturned).not.toHaveBeenCalled();
  });
});
