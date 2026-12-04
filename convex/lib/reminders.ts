import {
  DUE_SOON_REMINDER_DAYS_BEFORE,
  OVERDUE_REMINDER_FIRST_DAYS_AFTER,
  OVERDUE_REMINDER_INTERVAL_DAYS,
  type ReminderEventType,
} from "./constants";
import { addDays, countDaysInclusive, isIsoDate } from "./dates";

// Every reminder is tied to the calendar day it is due ("reminder date"),
// which is also the scope of its idempotency key. One key per reminder date
// means a re-run on the same day never sends twice, and each two-day overdue
// nudge gets a key of its own.

function daysBetween(fromDate: string, toDate: string): number {
  return countDaysInclusive(fromDate, toDate) - 1;
}

// The loan-started notice belongs to the start date even when it goes out
// later (a loan approved after that day's run), so it is sent only once.
export function loanStartedReminderDate(startDate: string): string {
  return startDate;
}

export function dueSoonReminderDate(endDate: string): string {
  return addDays(endDate, -DUE_SOON_REMINDER_DAYS_BEFORE);
}

// The latest overdue reminder date on or before today, or null while the loan
// is not late enough. If n8n missed a run, only this one is sent: a borrower
// who is late gets one nudge, not a burst of the ones that were missed.
export function currentOverdueReminderDate(endDate: string, today: string): string | null {
  const daysLate = daysBetween(endDate, today);
  if (daysLate < OVERDUE_REMINDER_FIRST_DAYS_AFTER) {
    return null;
  }
  const intervals = Math.floor(
    (daysLate - OVERDUE_REMINDER_FIRST_DAYS_AFTER) / OVERDUE_REMINDER_INTERVAL_DAYS,
  );
  return addDays(
    endDate,
    OVERDUE_REMINDER_FIRST_DAYS_AFTER + intervals * OVERDUE_REMINDER_INTERVAL_DAYS,
  );
}

export function nextOverdueReminderDate(endDate: string, today: string): string {
  const current = currentOverdueReminderDate(endDate, today);
  return current === null
    ? addDays(endDate, OVERDUE_REMINDER_FIRST_DAYS_AFTER)
    : addDays(current, OVERDUE_REMINDER_INTERVAL_DAYS);
}

// Guards n8n write-backs: a key may only name a day this loan's schedule
// could produce, so a reminder can never be filed for an arbitrary date.
export function isReminderDateFor(
  type: ReminderEventType,
  reminderDate: string,
  { startDate, endDate }: { startDate: string; endDate: string },
): boolean {
  if (!isIsoDate(reminderDate)) {
    return false;
  }
  if (type === "loan_started_reminder") {
    return reminderDate === loanStartedReminderDate(startDate);
  }
  if (type === "due_soon_reminder") {
    return reminderDate === dueSoonReminderDate(endDate);
  }
  const daysLate = daysBetween(endDate, reminderDate);
  return (
    daysLate >= OVERDUE_REMINDER_FIRST_DAYS_AFTER &&
    (daysLate - OVERDUE_REMINDER_FIRST_DAYS_AFTER) % OVERDUE_REMINDER_INTERVAL_DAYS === 0
  );
}
