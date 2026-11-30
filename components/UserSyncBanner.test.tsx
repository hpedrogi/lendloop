import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useUserSync, type UserSyncStatus } from "@/components/providers/UserSync";
import { MAIN_CONTENT_ID } from "@/lib/layout";
import { UserSyncBanner } from "./UserSyncBanner";

vi.mock("@/components/providers/UserSync", () => ({
  useUserSync: vi.fn(),
}));

const retry = vi.fn();
const SYNC_ERROR_MESSAGE = "Your session has expired. Please sign in again.";

function mockSyncState(status: UserSyncStatus, errorMessage: string | null = null) {
  vi.mocked(useUserSync).mockReturnValue({ status, errorMessage, retry });
}

describe("UserSyncBanner", () => {
  beforeEach(() => {
    retry.mockReset();
    vi.mocked(useUserSync).mockReset();
  });

  it("announces the sync error with its friendly message", () => {
    mockSyncState("error", SYNC_ERROR_MESSAGE);

    render(<UserSyncBanner />);

    expect(screen.getByRole("alert")).toHaveTextContent(SYNC_ERROR_MESSAGE);
  });

  it("retries the sync once when Try again is clicked", async () => {
    mockSyncState("error", SYNC_ERROR_MESSAGE);

    render(<UserSyncBanner />);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("keeps focus on the button while a retry is in flight", async () => {
    mockSyncState("error", SYNC_ERROR_MESSAGE);
    retry.mockImplementation(() => mockSyncState("syncing"));

    render(<UserSyncBanner />);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    const button = screen.getByRole("button", { name: "Retrying…" });
    expect(screen.getByRole("alert")).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveFocus();
  });

  it("ignores clicks while a retry is in flight", async () => {
    mockSyncState("error", SYNC_ERROR_MESSAGE);
    retry.mockImplementation(() => mockSyncState("syncing"));

    render(<UserSyncBanner />);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await userEvent.click(screen.getByRole("button", { name: "Retrying…" }));

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("keeps focus on Try again when the retry fails again", async () => {
    mockSyncState("error", SYNC_ERROR_MESSAGE);
    retry.mockImplementation(() => mockSyncState("syncing"));

    const { rerender } = render(<UserSyncBanner />);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    mockSyncState("error", SYNC_ERROR_MESSAGE);
    rerender(<UserSyncBanner />);

    const button = screen.getByRole("button", { name: "Try again" });
    expect(button).not.toHaveAttribute("aria-disabled");
    expect(button).toHaveFocus();
  });

  it("moves focus to the main content when the retry succeeds", async () => {
    mockSyncState("error", SYNC_ERROR_MESSAGE);
    retry.mockImplementation(() => mockSyncState("syncing"));

    const { rerender } = render(
      <>
        <UserSyncBanner />
        <main id={MAIN_CONTENT_ID} tabIndex={-1} />
      </>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    mockSyncState("synced");
    rerender(
      <>
        <UserSyncBanner />
        <main id={MAIN_CONTENT_ID} tabIndex={-1} />
      </>,
    );

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveFocus();
  });

  it.each<UserSyncStatus>(["idle", "syncing", "synced"])("renders nothing while %s", (status) => {
    mockSyncState(status);

    const { container } = render(<UserSyncBanner />);

    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
