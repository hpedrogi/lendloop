import {
  DUE_SOON_REMINDER_LABEL,
  GENERIC_NOTIFICATION_LABEL,
  LOAN_STARTED_REMINDER_LABEL,
  NOTIFICATION_NOTICE_LABELS,
  OVERDUE_REMINDER_LABEL,
} from "@/convex/lib/constants";
import type { LoanActivity } from "@/convex/lib/activity";

const REMINDER_LABELS = {
  loan_started_reminder: LOAN_STARTED_REMINDER_LABEL,
  due_soon_reminder: DUE_SOON_REMINDER_LABEL,
  overdue_reminder: OVERDUE_REMINDER_LABEL,
} as const;

export function describeActivity({
  type,
  status,
  notifiedStatus,
}: Pick<LoanActivity, "type" | "status" | "notifiedStatus">): string {
  const subject =
    type !== "request_notification"
      ? REMINDER_LABELS[type]
      : notifiedStatus === null
        ? GENERIC_NOTIFICATION_LABEL
        : NOTIFICATION_NOTICE_LABELS[notifiedStatus];
  return `${subject} ${status}`;
}

// Short wording for tight spots; the full describeActivity text goes in the tooltip.
export function summarizeActivity({ type, status }: Pick<LoanActivity, "type" | "status">): string {
  const subject = type === "request_notification" ? "Notification" : "Reminder";
  if (status === "failed") {
    return `${subject} failed`;
  }
  return type === "request_notification" ? "Notified" : "Reminder sent";
}
