import { DUE_SOON_REMINDER_DAYS_BEFORE, type LoanLifecycleStep } from "@/convex/lib/constants";
import { addDays, countDaysInclusive } from "@/convex/lib/dates";
import type { LifecycleStep } from "@/convex/lib/lifecycle";

export type LoanStanding = "on_track" | "due_soon" | "overdue";

export const LOAN_STANDING_LABELS: Record<LoanStanding, string> = {
  on_track: "On track",
  due_soon: "Due soon",
  overdue: "Overdue",
};

export const LIFECYCLE_STEP_LABELS: Record<LoanLifecycleStep, string> = {
  request_received: "Request received",
  request_approved: "Request approved",
  loan_started: "Loan started",
  due_soon_reminder: "1 day left reminder",
  overdue_reminder: "Overdue reminder",
};

// "Due soon" starts the day the due-soon reminder goes out, so the badge and
// the reminder always agree.
export function getLoanStanding(endDate: string, today: string): LoanStanding {
  if (today > endDate) {
    return "overdue";
  }
  return today >= addDays(endDate, -DUE_SOON_REMINDER_DAYS_BEFORE) ? "due_soon" : "on_track";
}

// Share of the loan already elapsed, from 0 on the first day to 1 on the end
// date, for the progress bar.
export function computeLoanProgress(startDate: string, endDate: string, today: string): number {
  if (today >= endDate) {
    return 1;
  }
  if (today <= startDate) {
    return 0;
  }
  return (countDaysInclusive(startDate, today) - 1) / (countDaysInclusive(startDate, endDate) - 1);
}

// Share of the loan the borrower still has, counting today: 1 on the first
// day, one day's worth on the end date and 0 once it is overdue.
export function computeTimeLeft(startDate: string, endDate: string, today: string): number {
  const totalDays = countDaysInclusive(startDate, endDate);
  if (today < startDate) {
    return 1;
  }
  if (today > endDate) {
    return 0;
  }
  return countDaysInclusive(today, endDate) / totalDays;
}

// Where an approved loan stands for the borrower, in whole days: until it
// starts, until it is due (0 on the end date itself) or since it was due.
export type BorrowedLoanTiming = { kind: "upcoming" | "active" | "overdue"; days: number };

function daysBetween(fromDate: string, toDate: string): number {
  return countDaysInclusive(fromDate, toDate) - 1;
}

export function getBorrowedLoanTiming(
  startDate: string,
  endDate: string,
  today: string,
): BorrowedLoanTiming {
  if (today < startDate) {
    return { kind: "upcoming", days: daysBetween(today, startDate) };
  }
  if (today > endDate) {
    return { kind: "overdue", days: daysBetween(endDate, today) };
  }
  return { kind: "active", days: daysBetween(today, endDate) };
}

export function formatDayCount(days: number): string {
  return days === 1 ? "1 day" : `${days} days`;
}

export function describeBorrowedLoanTiming({ kind, days }: BorrowedLoanTiming): string {
  switch (kind) {
    case "upcoming":
      return days === 1 ? "Starts tomorrow" : `Starts in ${days} days`;
    case "active":
      if (days === 0) return "Due today";
      return days === 1 ? "Due tomorrow" : `${days} days left`;
    case "overdue":
      return `Overdue by ${formatDayCount(days)}`;
  }
}

// The line above the borrower's countdown bar, for a loan that has started.
// "Remaining" counts today, so the first day reads "5 of 5" and the end date
// is the last one.
export function describeCountdown(timing: BorrowedLoanTiming, totalDays: number): string {
  if (timing.kind === "overdue") {
    return `Time expired · ${formatDayCount(timing.days)} overdue`;
  }
  const daysRemaining = timing.days + 1;
  return daysRemaining === 1
    ? `Last day of ${totalDays}`
    : `${daysRemaining} of ${totalDays} days remaining`;
}

export function describeStepStatus({
  status,
  scheduledFor,
}: Pick<LifecycleStep, "status" | "scheduledFor">): string {
  switch (status) {
    case "sent":
      return "Sent";
    case "failed":
      return "Failed";
    case "skipped":
      return "Not sent";
    case "pending":
      // A notice has no date: it is being delivered (or retried) right now.
      return scheduledFor === null ? "Sending" : "Scheduled";
  }
}
