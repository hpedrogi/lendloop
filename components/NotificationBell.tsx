"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { useUserSync } from "@/components/providers/UserSync";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { NotificationType } from "@/convex/lib/constants";
import { getErrorMessage } from "@/lib/errors";
import { formatTimestampDate } from "@/lib/local-date";
import { describeNotification, formatUnreadBadge, getNotificationHref } from "@/lib/notifications";
import { formatRelativeTime } from "@/lib/relative-time";
import { useNow } from "@/lib/use-now";

type NotificationItem = {
  _id: Id<"notifications">;
  type: NotificationType;
  isRead: boolean;
};

// Header bell with the latest loan status updates. Opening it changes
// nothing; a notification is marked read only when the user opens it, so an
// accidental click on the bell never hides news.
export function NotificationBell() {
  const router = useRouter();
  const { status } = useUserSync();
  const data = useQuery(api.notifications.listMyNotifications, status === "synced" ? {} : "skip");
  const markNotificationRead = useMutation(api.notifications.markNotificationRead);
  const markAllNotificationsRead = useMutation(api.notifications.markAllNotificationsRead);
  const now = useNow();

  const [isOpen, setIsOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  const notifications = data?.notifications ?? [];
  const unreadCount = data?.unreadCount ?? 0;
  const badge =
    unreadCount > 0 ? formatUnreadBadge(unreadCount, data?.hasMoreUnread ?? false) : null;

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    function closeOnOutsideClick(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isOpen]);

  function togglePanel() {
    setErrorMessage(null);
    setIsOpen((open) => !open);
  }

  // Written before navigating, so the badge is already right on the next screen.
  async function openNotification(event: MouseEvent<HTMLAnchorElement>, item: NotificationItem) {
    event.preventDefault();
    setErrorMessage(null);
    if (!item.isRead) {
      try {
        await markNotificationRead({ notificationId: item._id });
      } catch (error) {
        setErrorMessage(getErrorMessage(error));
        return;
      }
    }
    setIsOpen(false);
    router.push(getNotificationHref(item.type));
  }

  async function markAllAsRead() {
    setErrorMessage(null);
    try {
      await markAllNotificationsRead({});
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label={badge === null ? "Notifications" : `Notifications, ${badge} unread`}
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={togglePanel}
        className="focus-ring relative inline-flex size-10 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-muted hover:text-ink"
      >
        <BellIcon />
        {badge !== null && (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 min-w-5 rounded-full bg-primary px-1.5 text-center text-[0.6875rem] leading-5 font-semibold text-on-primary motion-safe:animate-badge-pop"
          >
            {badge}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          id={panelId}
          className="absolute right-0 z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] origin-top-right rounded-lg border border-line bg-card shadow-popover motion-safe:animate-popover-in"
        >
          <div className="flex items-center justify-between gap-4 border-b border-line px-4 py-3">
            <h2 className="text-headline-sm">Notifications</h2>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllAsRead}
                className="focus-ring rounded-md text-xs font-medium text-primary hover:text-primary-hover"
              >
                Mark all as read
              </button>
            )}
          </div>

          {errorMessage !== null && (
            <p
              role="alert"
              className="border-b border-line bg-error-container px-4 py-2 text-xs text-on-error-container"
            >
              {errorMessage}
            </p>
          )}

          {notifications.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-ink-subtle">No notifications yet.</p>
          ) : (
            <ul
              aria-label="Notifications"
              className="max-h-96 divide-y divide-line overflow-y-auto"
            >
              {notifications.map((item) => (
                <li key={item._id}>
                  <Link
                    href={getNotificationHref(item.type)}
                    onClick={(event) => openNotification(event, item)}
                    className={`focus-ring flex gap-3 px-4 py-3 text-sm transition-colors hover:bg-muted ${
                      item.isRead ? "text-ink-muted" : "bg-primary/5 text-ink"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-1.5 size-2 shrink-0 rounded-full ${item.isRead ? "bg-transparent" : "bg-primary"}`}
                    />
                    <span className="flex flex-col gap-0.5">
                      <span className={item.isRead ? "" : "font-medium"}>
                        {describeNotification(item.type, item.toolName)}
                      </span>
                      <time
                        dateTime={new Date(item.createdAt).toISOString()}
                        title={formatTimestampDate(item.createdAt)}
                        className="text-xs text-ink-subtle"
                      >
                        {now === null
                          ? formatTimestampDate(item.createdAt)
                          : formatRelativeTime(item.createdAt, now)}
                      </time>
                      {!item.isRead && <span className="sr-only">Unread</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function BellIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-5"
    >
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}
