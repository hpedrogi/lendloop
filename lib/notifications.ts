import type { NotificationType } from "@/convex/lib/constants";

// Lenders act on new requests in "Incoming requests"; every other update is
// about the caller's own borrowing.
const NOTIFICATION_HREFS: Record<NotificationType, string> = {
  request_received: "/incoming",
  request_approved: "/requests",
  request_declined: "/requests",
  loan_returned: "/requests",
  request_cancelled: "/requests",
  loan_started_reminder: "/requests",
  due_soon_reminder: "/requests",
  overdue_reminder: "/requests",
};

const NOTIFICATION_MESSAGES: Record<NotificationType, (toolName: string) => string> = {
  request_received: (tool) => `New request to borrow your ${tool}`,
  request_approved: (tool) => `Your request for ${tool} was approved`,
  request_declined: (tool) => `Your request for ${tool} was declined`,
  loan_returned: (tool) => `${tool} was marked as returned`,
  request_cancelled: (tool) =>
    `Your request for ${tool} was cancelled because the listing was removed`,
  loan_started_reminder: (tool) => `Your loan of ${tool} has started`,
  // "Soon" rather than "tomorrow": a missed run sends it on the end date itself.
  due_soon_reminder: (tool) => `Reminder: ${tool} is due back soon`,
  overdue_reminder: (tool) => `${tool} is overdue. Please return it to its owner`,
};

// The server sends an empty name if the tool record is gone.
const UNKNOWN_TOOL_NAME = "a tool";

export function getNotificationHref(type: NotificationType): string {
  return NOTIFICATION_HREFS[type];
}

export function describeNotification(type: NotificationType, toolName: string): string {
  return NOTIFICATION_MESSAGES[type](toolName === "" ? UNKNOWN_TOOL_NAME : toolName);
}

export function formatUnreadBadge(count: number, hasMore: boolean): string {
  return hasMore ? `${count}+` : String(count);
}
