import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useMutation, useQuery } from "convex/react";
import { getFunctionName, type FunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useUserSync, type UserSyncStatus } from "@/components/providers/UserSync";
import type { Id } from "@/convex/_generated/dataModel";
import { formatLocalIsoDate } from "@/lib/local-date";
import { IncomingRequests, type IncomingRequest } from "./IncomingRequests";

vi.mock("convex/react", () => ({ useQuery: vi.fn(), useMutation: vi.fn() }));
vi.mock("@/components/providers/UserSync", () => ({ useUserSync: vi.fn() }));

const PENDING: IncomingRequest = {
  _id: "loan_pending" as Id<"loans">,
  requestedAt: new Date(2026, 10, 28, 9, 30).getTime(),
  startDate: "2026-12-10",
  endDate: "2026-12-12",
  status: "requested",
  toolName: "Cordless drill",
  toolCategory: "power_tools",
  toolImageUrl: null,
  borrowerName: "Ana Borrower",
  isBorrowerTrusted: false,
  activity: [],
};
const APPROVED: IncomingRequest = {
  ...PENDING,
  _id: "loan_approved" as Id<"loans">,
  status: "approved",
  toolName: "Family tent",
  toolCategory: "camping",
};
const RETURNED: IncomingRequest = {
  ...PENDING,
  _id: "loan_returned" as Id<"loans">,
  status: "returned",
  toolName: "Ladder",
};
const DECLINED: IncomingRequest = {
  ...PENDING,
  _id: "loan_declined" as Id<"loans">,
  status: "declined",
  toolName: "Hedge trimmer",
};

// LatestNotification has its own suite; here it only proves the row passes the events on.
vi.mock("./LatestNotification", () => ({
  LatestNotification: ({ activity }: { activity: unknown[] }) =>
    activity.length > 0 ? <p>{activity.length} automation events</p> : null,
}));

const mutations = {
  "loans:approveLoan": vi.fn(),
  "loans:declineLoan": vi.fn(),
  "loans:markLoanReturned": vi.fn(),
};

function mockSync(status: UserSyncStatus) {
  vi.mocked(useUserSync).mockReturnValue({ status, errorMessage: null, retry: vi.fn() });
}

function itemFor(toolName: string) {
  const item = screen
    .getAllByRole("listitem")
    .find((candidate) => within(candidate).queryByRole("heading", { name: toolName }) !== null);
  if (item === undefined) {
    throw new Error(`No request for ${toolName}`);
  }
  return item;
}

describe("IncomingRequests", () => {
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
    for (const mutation of Object.values(mutations)) {
      mutation.mockReset();
      mutation.mockResolvedValue(null);
    }
    vi.mocked(useMutation).mockImplementation(
      ((reference: FunctionReference<"mutation">) =>
        mutations[
          getFunctionName(reference) as keyof typeof mutations
        ]) as unknown as typeof useMutation,
    );
    mockSync("synced");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("skips the query until the profile is synced", () => {
    mockSync("syncing");
    vi.mocked(useQuery).mockReturnValue(undefined);

    render(<IncomingRequests />);

    expect(vi.mocked(useQuery).mock.calls[0][1]).toBe("skip");
    expect(screen.getByText(/loading incoming requests/i)).toBeInTheDocument();
  });

  it("explains that nothing has come in yet", () => {
    vi.mocked(useQuery).mockReturnValue([]);

    render(<IncomingRequests />);

    expect(screen.getByText(/no one has asked to borrow your tools yet/i)).toBeInTheDocument();
  });

  it("shows who asked, for which tool and its status", () => {
    vi.mocked(useQuery).mockReturnValue([PENDING]);

    render(<IncomingRequests />);

    const item = itemFor("Cordless drill");
    expect(within(item).getByText("Power tools")).toBeInTheDocument();
    expect(within(item).getByText(/ana borrower/i)).toBeInTheDocument();
    expect(within(item).getByText("Pending")).toBeInTheDocument();
    expect(within(item).queryByText("Trusted Lender")).not.toBeInTheDocument();
  });

  it("shows the cover photo of the requested tool", () => {
    vi.mocked(useQuery).mockReturnValue([
      { ...PENDING, toolImageUrl: "https://deployment.test/api/storage/drill" },
    ]);

    render(<IncomingRequests />);

    expect(
      within(itemFor("Cordless drill")).getByRole("img", { name: "Photo of Cordless drill" }),
    ).toBeInTheDocument();
  });

  it("shows a decorative placeholder for a tool without photos", () => {
    vi.mocked(useQuery).mockReturnValue([PENDING]);

    render(<IncomingRequests />);

    expect(within(itemFor("Cordless drill")).queryByRole("img")).not.toBeInTheDocument();
  });

  it("shows the automation activity of each request", () => {
    vi.mocked(useQuery).mockReturnValue([
      {
        ...PENDING,
        activity: [
          { type: "request_notification", status: "sent", notifiedStatus: "requested", at: 0 },
        ],
      },
    ]);

    render(<IncomingRequests />);

    expect(within(itemFor("Cordless drill")).getByText("1 automation events")).toBeInTheDocument();
  });

  it("shows the Trusted Lender badge when the borrower is a Trusted Lender", () => {
    vi.mocked(useQuery).mockReturnValue([{ ...PENDING, isBorrowerTrusted: true }]);

    render(<IncomingRequests />);

    expect(within(itemFor("Cordless drill")).getByText("Trusted Lender")).toBeInTheDocument();
  });

  it("opens the borrower's profile from their name", async () => {
    // The list and the profile dialog share useQuery; only the latter passes a loanId.
    vi.mocked(useQuery).mockImplementation(((_query: unknown, args: unknown) =>
      typeof args === "object" && args !== null && "loanId" in args
        ? undefined
        : [PENDING]) as typeof useQuery);
    render(<IncomingRequests />);
    await userEvent.click(
      within(itemFor("Cordless drill")).getByRole("button", { name: "Ana Borrower" }),
    );

    expect(screen.getByRole("dialog", { name: "Ana Borrower" })).toBeInTheDocument();
    expect(vi.mocked(useQuery)).toHaveBeenCalledWith(expect.anything(), { loanId: PENDING._id });
  });

  it("does not offer a profile for a former member", () => {
    vi.mocked(useQuery).mockReturnValue([{ ...PENDING, borrowerName: null }]);

    render(<IncomingRequests />);

    expect(within(itemFor("Cordless drill")).getByText(/a former member/i)).toBeInTheDocument();
    expect(
      within(itemFor("Cordless drill")).queryByRole("button", { name: /former member/i }),
    ).not.toBeInTheDocument();
  });

  it("shows when each request was received", () => {
    vi.mocked(useQuery).mockReturnValue([PENDING]);

    render(<IncomingRequests />);

    expect(within(itemFor("Cordless drill")).getByText(/received/i)).toHaveTextContent(
      `Received ${formatLocalIsoDate("2026-11-28")}`,
    );
  });

  it("offers only the actions allowed by each status", () => {
    vi.mocked(useQuery).mockReturnValue([PENDING, APPROVED, RETURNED]);

    render(<IncomingRequests />);

    const pending = itemFor("Cordless drill");
    expect(within(pending).getByRole("button", { name: /approve/i })).toBeInTheDocument();
    expect(within(pending).getByRole("button", { name: /decline/i })).toBeInTheDocument();
    expect(within(pending).queryByRole("button", { name: /returned/i })).not.toBeInTheDocument();

    const approved = itemFor("Family tent");
    expect(within(approved).getByRole("button", { name: /mark .* returned/i })).toBeInTheDocument();
    expect(within(approved).queryByRole("button", { name: /approve/i })).not.toBeInTheDocument();

    // A returned loan offers no action; the borrower's name is the only button.
    expect(
      within(itemFor("Ladder"))
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Ana Borrower"]);
  });

  it("separates requests awaiting an answer from the history", () => {
    vi.mocked(useQuery).mockReturnValue([APPROVED, PENDING, RETURNED]);

    render(<IncomingRequests />);

    const pending = screen.getByRole("list", { name: "Requests awaiting your answer" });
    expect(
      within(pending)
        .getAllByRole("heading")
        .map((h) => h.textContent),
    ).toEqual(["Cordless drill"]);
    const history = screen.getByRole("list", { name: "Request history" });
    expect(
      within(history)
        .getAllByRole("heading")
        .map((h) => h.textContent),
    ).toEqual(["Family tent", "Ladder"]);
  });

  it("says when no request is waiting for an answer", () => {
    vi.mocked(useQuery).mockReturnValue([RETURNED]);

    render(<IncomingRequests />);

    expect(screen.getByText(/no requests are waiting for your answer/i)).toBeInTheDocument();
  });

  it("shows every history status by default, with its count", () => {
    vi.mocked(useQuery).mockReturnValue([
      APPROVED,
      RETURNED,
      { ...RETURNED, _id: "loan_r2" as Id<"loans"> },
    ]);

    render(<IncomingRequests />);

    const filters = screen.getByRole("group", { name: "Show requests by status" });
    expect(
      within(filters)
        .getAllByRole("button")
        .map((button) => [button.textContent, button.getAttribute("aria-pressed")]),
    ).toEqual([
      ["Approved (1)", "true"],
      ["Declined (0)", "true"],
      ["Returned (2)", "true"],
      ["Cancelled (0)", "true"],
    ]);
  });

  it("hides and shows history requests as their status is toggled, several at once", async () => {
    vi.mocked(useQuery).mockReturnValue([PENDING, APPROVED, DECLINED, RETURNED]);
    render(<IncomingRequests />);
    const filters = screen.getByRole("group", { name: "Show requests by status" });

    await userEvent.click(within(filters).getByRole("button", { name: /approved/i }));
    await userEvent.click(within(filters).getByRole("button", { name: /returned/i }));

    expect(within(filters).getByRole("button", { name: /approved/i })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    const history = screen.getByRole("list", { name: "Request history" });
    expect(
      within(history)
        .getAllByRole("heading")
        .map((h) => h.textContent),
    ).toEqual(["Hedge trimmer"]);
    // Pending requests are never filtered out.
    expect(itemFor("Cordless drill")).toBeInTheDocument();

    await userEvent.click(within(filters).getByRole("button", { name: /approved/i }));

    expect(
      within(history)
        .getAllByRole("heading")
        .map((h) => h.textContent),
    ).toEqual(["Family tent", "Hedge trimmer"]);
  });

  it("asks to pick a status when every history status is off", async () => {
    vi.mocked(useQuery).mockReturnValue([APPROVED]);
    render(<IncomingRequests />);
    const filters = screen.getByRole("group", { name: "Show requests by status" });

    for (const button of within(filters).getAllByRole("button")) {
      await userEvent.click(button);
    }

    expect(screen.queryByRole("list", { name: "Request history" })).not.toBeInTheDocument();
    expect(screen.getByText(/select a status to see its requests/i)).toBeInTheDocument();
  });

  it("says when no history request matches the selected statuses", async () => {
    vi.mocked(useQuery).mockReturnValue([APPROVED]);
    render(<IncomingRequests />);

    await userEvent.click(screen.getByRole("button", { name: /approved \(1\)/i }));

    expect(screen.getByText(/no requests with the selected statuses/i)).toBeInTheDocument();
  });

  it.each([
    ["Approve", /approve/i, "loans:approveLoan", PENDING, /approved/i],
    ["Decline", /decline/i, "loans:declineLoan", PENDING, /declined/i],
  ] as const)(
    "%s calls its mutation and confirms it",
    async (_label, button, name, request, message) => {
      vi.mocked(useQuery).mockReturnValue([request]);
      render(<IncomingRequests />);

      await userEvent.click(
        within(itemFor(request.toolName ?? "")).getByRole("button", { name: button }),
      );

      expect(mutations[name]).toHaveBeenCalledWith({ loanId: request._id });
      expect(await screen.findByRole("status")).toHaveTextContent(message);
    },
  );

  it("asks for a rating before marking a loan as returned", async () => {
    vi.mocked(useQuery).mockReturnValue([APPROVED]);
    render(<IncomingRequests />);

    await userEvent.click(
      within(itemFor("Family tent")).getByRole("button", { name: /mark .* returned/i }),
    );

    expect(
      screen.getByRole("dialog", { name: "Mark Family tent as returned" }),
    ).toBeInTheDocument();
    expect(mutations["loans:markLoanReturned"]).not.toHaveBeenCalled();
  });

  it("confirms the return once the rating is saved", async () => {
    vi.mocked(useQuery).mockReturnValue([APPROVED]);
    render(<IncomingRequests />);

    await userEvent.click(
      within(itemFor("Family tent")).getByRole("button", { name: /mark .* returned/i }),
    );
    await userEvent.click(screen.getByRole("radio", { name: "5 stars" }));
    await userEvent.click(screen.getByRole("button", { name: "Save and mark as returned" }));

    expect(mutations["loans:markLoanReturned"]).toHaveBeenCalledWith({
      loanId: APPROVED._id,
      rating: 5,
    });
    expect(await screen.findByRole("status")).toHaveTextContent("Family tent marked as returned.");
  });

  it("shows a friendly message when the action is rejected", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mutations["loans:approveLoan"].mockRejectedValue(new ConvexError({ code: "DATE_CONFLICT" }));
    vi.mocked(useQuery).mockReturnValue([PENDING]);
    render(<IncomingRequests />);

    await userEvent.click(
      within(itemFor("Cordless drill")).getByRole("button", { name: /approve/i }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(/already booked/i);
  });
});
