import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import {
  AUTOMATION_EVENT_TYPE_LABELS,
  AUTOMATION_FAILURE_REASON_LABELS,
  NOTIFICATION_NOTICE_LABELS,
  type AutomationDetailKind,
  type AutomationDetailOutcome,
  type LoanStatus,
  type ReminderEventType,
} from "@/convex/lib/constants";

export type AutomationDetail = FunctionReturnType<
  typeof api.admin.listAutomationDetails
>["items"][number];

export const AUTOMATION_DETAIL_TITLES: Record<AutomationDetailKind, string> = {
  delivered: "Delivered",
  queued: "Queued for a retry",
  failed: "Failed",
  failed_attempts: "Failed attempts",
  reminders_today: "Reminders sent today",
  reminders_tomorrow: "Reminders due tomorrow",
};

export const AUTOMATION_DETAIL_EMPTY_MESSAGES: Record<AutomationDetailKind, string> = {
  delivered: "Nothing was delivered in this period.",
  queued: "Nothing is waiting for a retry.",
  failed: "Nothing failed in this period.",
  failed_attempts: "No failed attempts in this period.",
  reminders_today: "No reminders went out today.",
  reminders_tomorrow: "No reminders are due tomorrow.",
};

export const AUTOMATION_OUTCOME_LABELS: Record<AutomationDetailOutcome, string> = {
  sent: "Sent",
  failed: "Failed",
  queued: "Retrying",
  scheduled: "Scheduled",
};

// The user action behind each notification.
const NOTIFICATION_TRIGGER_LABELS: Record<LoanStatus, string> = {
  requested: "Borrow request created",
  approved: "Request approved by the lender",
  declined: "Request declined by the lender",
  returned: "Loan marked as returned",
  cancelled: "Request cancelled",
};

// Reminders have no user action behind them: the daily n8n run sends them
// on a schedule tied to the loan dates.
const REMINDER_TRIGGER_LABELS: Record<ReminderEventType, string> = {
  loan_started_reminder: "Daily run · the loan starts",
  due_soon_reminder: "Daily run · the loan ends tomorrow",
  overdue_reminder: "Daily run · the loan is overdue",
};

export function describeMessage({
  type,
  notifiedStatus,
}: Pick<AutomationDetail, "type" | "notifiedStatus">): string {
  if (type === "request_notification" && notifiedStatus !== null) {
    return NOTIFICATION_NOTICE_LABELS[notifiedStatus];
  }
  return AUTOMATION_EVENT_TYPE_LABELS[type];
}

export function describeTrigger({
  type,
  notifiedStatus,
}: Pick<AutomationDetail, "type" | "notifiedStatus">): string {
  if (type !== "request_notification") {
    return REMINDER_TRIGGER_LABELS[type];
  }
  return notifiedStatus === null
    ? "Loan status change"
    : NOTIFICATION_TRIGGER_LABELS[notifiedStatus];
}

export function describeFailure(failure: NonNullable<AutomationDetail["failure"]>): string {
  const cause =
    failure.httpStatus === null
      ? AUTOMATION_FAILURE_REASON_LABELS[failure.reason]
      : `HTTP ${failure.httpStatus}`;
  return `Attempt ${failure.attempt} · ${cause} · ${failure.willRetry ? "will retry" : "not retried"}`;
}
