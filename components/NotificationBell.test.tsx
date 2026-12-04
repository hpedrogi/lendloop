import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConvexError } from "convex/values";
import { useMutation, useQuery } from "convex/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useUserSync, type UserSyncStatus } from "@/components/providers/UserSync";
import type { Id } from "@/convex/_generated/dataModel";
import type { NotificationType } from "@/convex/lib/constants";
import { NotificationBell } from "./NotificationBell";

const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: pushMock }) }));
vi.mock("convex/react", () => ({ useQuery: vi.fn(), useMutation: vi.fn() }));
vi.mock("@/components/providers/UserSync", () => ({ useUserSync: vi.fn() }));

const NOW = Date.UTC(2026, 11, 2, 12, 0);
vi.mock("@/lib/use-now", () => ({ useNow: () => NOW }));

type Item = {
  _id: Id<"notifications">;
  type: NotificationType;
  toolName: string;
  createdAt: number;
  isRead: boolean;
};

function item(id: string, type: NotificationType, isRead = false): Item {
  return {
    _id: id as Id<"notifications">,
    type,
    toolName: "Drill",
    createdAt: NOW - 2 * 60 * 60 * 1000,
    isRead,
  };
}

const markOneMock = vi.fn();
const markAllMock = vi.fn();

function mockState({
  notifications = [] as Item[],
  unreadCount = 0,
  hasMoreUnread = false,
  status = "synced" as UserSyncStatus,
} = {}) {
  vi.mocked(useUserSync).mockReturnValue({ status, errorMessage: null, retry: vi.fn() });
  vi.mocked(useQuery).mockReturnValue(
    status === "synced" ? { notifications, unreadCount, hasMoreUnread } : undefined,
  );
}

describe("NotificationBell", () => {
  beforeEach(() => {
    pushMock.mockReset();
    markOneMock.mockReset().mockResolvedValue(null);
    markAllMock.mockReset().mockResolvedValue(null);
    vi.mocked(useQuery).mockReset();
    // The component asks for markNotificationRead first, then markAllNotificationsRead.
    let call = 0;
    vi.mocked(useMutation).mockImplementation((() => {
      call += 1;
      return call % 2 === 1 ? markOneMock : markAllMock;
    }) as unknown as typeof useMutation);
  });

  it("shows the unread count on the bell", () => {
    mockState({ notifications: [item("n1", "request_received")], unreadCount: 1 });
    render(<NotificationBell />);

    const bell = screen.getByRole("button", { name: "Notifications, 1 unread" });
    expect(bell).toHaveAttribute("aria-expanded", "false");
    expect(within(bell).getByText("1")).toBeInTheDocument();
  });

  it("caps the badge and hides it when everything is read", () => {
    mockState({ unreadCount: 9, hasMoreUnread: true });
    const { rerender } = render(<NotificationBell />);
    expect(screen.getByRole("button", { name: "Notifications, 9+ unread" })).toHaveTextContent(
      "9+",
    );

    mockState({ notifications: [item("n1", "request_approved", true)] });
    rerender(<NotificationBell />);
    expect(screen.getByRole("button", { name: "Notifications" })).not.toHaveTextContent(/\d/);
  });

  it("lists the updates with how long ago they happened", async () => {
    const user = userEvent.setup();
    mockState({
      notifications: [item("n1", "request_approved"), item("n2", "request_received", true)],
      unreadCount: 1,
    });
    render(<NotificationBell />);

    await user.click(screen.getByRole("button", { name: /Notifications/ }));

    const [approved, received] = within(
      screen.getByRole("list", { name: "Notifications" }),
    ).getAllByRole("link");
    expect(approved).toHaveTextContent("Your request for Drill was approved");
    expect(approved).toHaveTextContent("2 hours ago");
    expect(approved).toHaveTextContent("Unread");
    expect(approved).toHaveAttribute("href", "/requests");
    expect(received).toHaveAttribute("href", "/incoming");
    expect(received).not.toHaveTextContent("Unread");
  });

  it("shows an empty state", async () => {
    const user = userEvent.setup();
    mockState();
    render(<NotificationBell />);

    await user.click(screen.getByRole("button", { name: "Notifications" }));

    expect(screen.getByText("No notifications yet.")).toBeInTheDocument();
  });

  it("marks a new request as read and opens Incoming requests", async () => {
    const user = userEvent.setup();
    mockState({ notifications: [item("n1", "request_received")], unreadCount: 1 });
    render(<NotificationBell />);

    await user.click(screen.getByRole("button", { name: /Notifications/ }));
    await user.click(screen.getByRole("link", { name: /New request to borrow your Drill/ }));

    expect(markOneMock).toHaveBeenCalledWith({ notificationId: "n1" });
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/incoming"));
    expect(screen.queryByRole("list", { name: "Notifications" })).not.toBeInTheDocument();
  });

  it("opens an already read notification without writing", async () => {
    const user = userEvent.setup();
    mockState({ notifications: [item("n1", "loan_returned", true)] });
    render(<NotificationBell />);

    await user.click(screen.getByRole("button", { name: "Notifications" }));
    await user.click(screen.getByRole("link", { name: /Drill was marked as returned/ }));

    expect(markOneMock).not.toHaveBeenCalled();
    expect(pushMock).toHaveBeenCalledWith("/requests");
  });

  it("explains a failed update and stays put", async () => {
    const user = userEvent.setup();
    markOneMock.mockRejectedValue(new ConvexError({ code: "NOT_FOUND" }));
    mockState({ notifications: [item("n1", "request_approved")], unreadCount: 1 });
    render(<NotificationBell />);

    await user.click(screen.getByRole("button", { name: /Notifications/ }));
    await user.click(screen.getByRole("link", { name: /approved/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't find/);
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("marks everything as read", async () => {
    const user = userEvent.setup();
    mockState({ notifications: [item("n1", "request_received")], unreadCount: 1 });
    render(<NotificationBell />);

    await user.click(screen.getByRole("button", { name: /Notifications/ }));
    await user.click(screen.getByRole("button", { name: "Mark all as read" }));

    expect(markAllMock).toHaveBeenCalledWith({});
  });

  it("closes with Escape and returns focus to the bell", async () => {
    const user = userEvent.setup();
    mockState({ notifications: [item("n1", "request_received")], unreadCount: 1 });
    render(<NotificationBell />);
    const bell = screen.getByRole("button", { name: /Notifications/ });

    await user.click(bell);
    expect(bell).toHaveAttribute("aria-expanded", "true");
    await user.keyboard("{Escape}");

    expect(bell).toHaveAttribute("aria-expanded", "false");
    expect(bell).toHaveFocus();
  });

  it("closes when clicking outside", async () => {
    const user = userEvent.setup();
    mockState();
    render(
      <>
        <NotificationBell />
        <p>Elsewhere</p>
      </>,
    );

    await user.click(screen.getByRole("button", { name: "Notifications" }));
    await user.click(screen.getByText("Elsewhere"));

    expect(screen.queryByText("No notifications yet.")).not.toBeInTheDocument();
  });

  it("does not ask for notifications before the profile is synced", () => {
    mockState({ status: "syncing" });
    render(<NotificationBell />);

    expect(vi.mocked(useQuery)).toHaveBeenCalledWith(expect.anything(), "skip");
    expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument();
  });
});
