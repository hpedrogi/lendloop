import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useMutation, useQuery } from "convex/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useUserSync, type UserSyncStatus } from "@/components/providers/UserSync";
import type { Id } from "@/convex/_generated/dataModel";
import type { CatalogTool } from "@/lib/tool-filters";
import { ToolBrowser } from "./ToolBrowser";

vi.mock("convex/react", () => ({ useQuery: vi.fn(), useMutation: vi.fn() }));
vi.mock("@/components/providers/UserSync", () => ({ useUserSync: vi.fn() }));

const DRILL: CatalogTool = {
  _id: "drill" as Id<"tools">,
  name: "Cordless drill",
  category: "power_tools",
  condition: "good",
  description: "18V with two batteries.",
  isAvailable: true,
  isOwnTool: false,
  isOwnerTrusted: false,
};
const TENT: CatalogTool = {
  _id: "tent" as Id<"tools">,
  name: "Family tent",
  category: "camping",
  condition: "fair",
  description: "Sleeps four.",
  isAvailable: false,
  isOwnTool: false,
  isOwnerTrusted: false,
};

// The catalog and the borrow dialog's booked ranges share useQuery; only the
// latter is called with a toolId.
function mockQueries(tools: CatalogTool[]) {
  vi.mocked(useQuery).mockImplementation(((_query: unknown, args: unknown) =>
    typeof args === "object" && args !== null && "toolId" in args ? [] : tools) as typeof useQuery);
}

function mockSync(status: UserSyncStatus) {
  vi.mocked(useUserSync).mockReturnValue({ status, errorMessage: null, retry: vi.fn() });
}

describe("ToolBrowser", () => {
  beforeAll(() => {
    // jsdom has no <dialog> modal support yet.
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.open = true;
    };
  });

  beforeEach(() => {
    vi.mocked(useQuery).mockReset();
    vi.mocked(useMutation).mockReturnValue(vi.fn() as unknown as ReturnType<typeof useMutation>);
    mockSync("synced");
  });

  it("skips the catalog query until the profile is synced", () => {
    mockSync("syncing");
    vi.mocked(useQuery).mockReturnValue(undefined);

    render(<ToolBrowser />);

    expect(vi.mocked(useQuery).mock.calls[0]?.[1]).toBe("skip");
    expect(screen.getByText("Loading tools…")).toBeInTheDocument();
  });

  it("lists every tool when no filter is set", () => {
    vi.mocked(useQuery).mockReturnValue([DRILL, TENT]);

    render(<ToolBrowser />);

    expect(screen.getByRole("heading", { name: "Cordless drill" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Family tent" })).toBeInTheDocument();
  });

  it("applies the name filter", async () => {
    vi.mocked(useQuery).mockReturnValue([DRILL, TENT]);

    render(<ToolBrowser />);
    await userEvent.type(screen.getByLabelText("Name"), "tent");

    expect(screen.queryByRole("heading", { name: "Cordless drill" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Family tent" })).toBeInTheDocument();
  });

  it("hides booked tools once a date range is chosen", async () => {
    vi.mocked(useQuery).mockReturnValue([DRILL, TENT]);

    render(<ToolBrowser />);
    await userEvent.type(screen.getByLabelText("From"), "2026-12-01");
    await userEvent.type(screen.getByLabelText("To"), "2026-12-03");

    expect(vi.mocked(useQuery)).toHaveBeenLastCalledWith(expect.anything(), {
      from: "2026-12-01",
      to: "2026-12-03",
    });
    expect(screen.queryByRole("heading", { name: "Family tent" })).not.toBeInTheDocument();
  });

  it("explains when no tool matches the filters", async () => {
    vi.mocked(useQuery).mockReturnValue([DRILL]);

    render(<ToolBrowser />);
    await userEvent.type(screen.getByLabelText("Name"), "kayak");

    expect(screen.getByText("No tools match these filters.")).toBeInTheDocument();
  });

  it("requests a tool for the filtered dates and confirms it", async () => {
    const requestLoan = vi.fn().mockResolvedValue("loan_1");
    vi.mocked(useMutation).mockReturnValue(
      requestLoan as unknown as ReturnType<typeof useMutation>,
    );
    mockQueries([DRILL]);

    render(<ToolBrowser />);
    await userEvent.type(screen.getByLabelText("From"), "2099-12-01");
    await userEvent.type(screen.getByLabelText("To"), "2099-12-03");
    await userEvent.click(screen.getByRole("button", { name: "Request to borrow Cordless drill" }));
    await userEvent.click(screen.getByRole("button", { name: "Send request" }));

    expect(requestLoan).toHaveBeenCalledWith({
      toolId: DRILL._id,
      startDate: "2099-12-01",
      endDate: "2099-12-03",
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Request sent for Cordless drill. Track it in My requests.",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
