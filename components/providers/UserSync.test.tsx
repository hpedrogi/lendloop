import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useConvexAuth, useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GENERIC_ERROR_MESSAGE, getErrorMessage } from "@/lib/errors";
import { UserSyncProvider, useUserSync } from "./UserSync";

vi.mock("convex/react", () => ({
  useConvexAuth: vi.fn(),
  useMutation: vi.fn(),
}));

const syncCurrentUser = vi.fn();

type AuthState = { isLoading: boolean; isAuthenticated: boolean };
const SIGNED_IN: AuthState = { isLoading: false, isAuthenticated: true };
const SIGNED_OUT: AuthState = { isLoading: false, isAuthenticated: false };
const LOADING: AuthState = { isLoading: true, isAuthenticated: false };

function mockAuthState(state: AuthState) {
  vi.mocked(useConvexAuth).mockReturnValue({ ...state, isRefreshing: false });
}

function SyncStatusProbe() {
  const { status, errorMessage, retry } = useUserSync();
  return (
    <div>
      <p data-testid="status">{status}</p>
      <p data-testid="error">{errorMessage ?? ""}</p>
      <button type="button" onClick={retry}>
        Retry
      </button>
    </div>
  );
}

function renderWithProvider() {
  return render(
    <UserSyncProvider>
      <SyncStatusProbe />
    </UserSyncProvider>,
  );
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe("UserSyncProvider", () => {
  beforeEach(() => {
    syncCurrentUser.mockReset().mockResolvedValue("user-id");
    vi.mocked(useMutation).mockReturnValue(
      syncCurrentUser as unknown as ReturnType<typeof useMutation>,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("moves from syncing to synced once the session is authenticated", async () => {
    mockAuthState(SIGNED_IN);
    const pending = deferred<string>();
    syncCurrentUser.mockReturnValue(pending.promise);

    renderWithProvider();

    expect(screen.getByTestId("status")).toHaveTextContent("syncing");
    await act(async () => pending.resolve("user-id"));
    expect(screen.getByTestId("status")).toHaveTextContent("synced");
    expect(screen.getByTestId("error")).toBeEmptyDOMElement();
    expect(syncCurrentUser).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["loading", LOADING],
    ["signed out", SIGNED_OUT],
  ])("stays idle and does not sync while %s", (_label, state) => {
    mockAuthState(state);

    renderWithProvider();

    expect(screen.getByTestId("status")).toHaveTextContent("idle");
    expect(syncCurrentUser).not.toHaveBeenCalled();
  });

  it("does not sync again on re-render", async () => {
    mockAuthState(SIGNED_IN);

    const { rerender } = renderWithProvider();
    rerender(
      <UserSyncProvider>
        <SyncStatusProbe />
      </UserSyncProvider>,
    );

    await screen.findByText("synced");
    expect(syncCurrentUser).toHaveBeenCalledTimes(1);
  });

  it("surfaces INVALID_IDENTITY as a friendly message and logs only the code", async () => {
    mockAuthState(SIGNED_IN);
    syncCurrentUser.mockRejectedValue(new ConvexError({ code: "INVALID_IDENTITY" }));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    renderWithProvider();

    await screen.findByText("error");
    expect(screen.getByTestId("error")).toHaveTextContent(
      getErrorMessage(new ConvexError({ code: "INVALID_IDENTITY" })),
    );
    expect(consoleError).toHaveBeenCalledTimes(1);
    const logged: unknown = JSON.parse(String(consoleError.mock.calls[0][0]));
    expect(logged).toEqual({ event: "user_sync_failed", code: "INVALID_IDENTITY" });
  });

  it("falls back to the generic message for unexpected failures", async () => {
    mockAuthState(SIGNED_IN);
    syncCurrentUser.mockRejectedValue(new Error("network down"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    renderWithProvider();

    await screen.findByText("error");
    expect(screen.getByTestId("error")).toHaveTextContent(GENERIC_ERROR_MESSAGE);
    const logged: unknown = JSON.parse(String(consoleError.mock.calls[0][0]));
    expect(logged).toEqual({ event: "user_sync_failed", code: null });
  });

  it("retries the sync on demand and recovers", async () => {
    mockAuthState(SIGNED_IN);
    syncCurrentUser.mockRejectedValueOnce(new Error("network down"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    renderWithProvider();
    await screen.findByText("error");
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));

    await screen.findByText("synced");
    expect(screen.getByTestId("error")).toBeEmptyDOMElement();
    expect(syncCurrentUser).toHaveBeenCalledTimes(2);
  });

  it("syncs again when another account signs in on the same tab", async () => {
    mockAuthState(SIGNED_IN);
    const { rerender } = renderWithProvider();
    await screen.findByText("synced");

    // A fresh element per rerender: React skips a rerender of the same element.
    const renderTree = () => (
      <UserSyncProvider>
        <SyncStatusProbe />
      </UserSyncProvider>
    );
    mockAuthState(SIGNED_OUT);
    rerender(renderTree());
    expect(screen.getByTestId("status")).toHaveTextContent("idle");

    mockAuthState(SIGNED_IN);
    rerender(renderTree());

    await screen.findByText("synced");
    expect(syncCurrentUser).toHaveBeenCalledTimes(2);
  });
});

describe("useUserSync", () => {
  it("fails loudly when used outside the provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() => render(<SyncStatusProbe />)).toThrow(/UserSyncProvider/);
  });
});
