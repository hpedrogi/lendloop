import { v, type Infer } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import type { AutomationEventStatus, LoanLifecycleStep } from "./constants";
import { buildIdempotencyKey, parseIdempotencyKey } from "./idempotency";
import {
  currentOverdueReminderDate,
  dueSoonReminderDate,
  loanStartedReminderDate,
  nextOverdueReminderDate,
} from "./reminders";
import { lifecycleStepStatusValidator, loanLifecycleStepValidator } from "./validators";

// One step of a lent item's automation timeline: what was delivered, when,
// and when the next one is due. Like the loan activity, it never carries the
// payload or anyone's contact.
export const lifecycleStepValidator = v.object({
  step: loanLifecycleStepValidator,
  status: lifecycleStepStatusValidator,
  // When the outcome was recorded; null until there is one.
  at: v.union(v.number(), v.null()),
  // Calendar day the reminder is (or was) due; null for notices, which go out
  // as soon as the loan changes.
  scheduledFor: v.union(v.string(), v.null()),
});

export type LifecycleStep = Infer<typeof lifecycleStepValidator>;

export type RecordedEvent = { status: AutomationEventStatus; at: number };
export type RecordedReminder = RecordedEvent & { reminderDate: string };

type LifecycleInput = {
  startDate: string;
  endDate: string;
  today: string;
  requestNotice: RecordedEvent | null;
  approvalNotice: RecordedEvent | null;
  loanStartedReminder: RecordedEvent | null;
  dueSoonReminder: RecordedEvent | null;
  latestOverdueReminder: RecordedReminder | null;
};

function noticeStep(step: LoanLifecycleStep, event: RecordedEvent | null): LifecycleStep {
  // No record yet means the scheduled delivery has not finished (it may be
  // between retries); a final failure is always recorded.
  return event === null
    ? { step, status: "pending", at: null, scheduledFor: null }
    : { step, status: event.status, at: event.at, scheduledFor: null };
}

function loanStartedStep(
  startDate: string,
  endDate: string,
  today: string,
  event: RecordedEvent | null,
): LifecycleStep {
  const reminderDate = loanStartedReminderDate(startDate);
  if (event !== null) {
    return { step: "loan_started", status: event.status, at: event.at, scheduledFor: reminderDate };
  }
  // n8n catches it up while the loan runs; once it ended the notice is moot.
  if (today > endDate) {
    return { step: "loan_started", status: "skipped", at: null, scheduledFor: reminderDate };
  }
  // Approved after its start day: it goes out with the next run, not in the past.
  const scheduledFor = today > reminderDate ? today : reminderDate;
  return { step: "loan_started", status: "pending", at: null, scheduledFor };
}

function dueSoonStep(endDate: string, today: string, event: RecordedEvent | null): LifecycleStep {
  const scheduledFor = dueSoonReminderDate(endDate);
  if (event !== null) {
    return { step: "due_soon_reminder", status: event.status, at: event.at, scheduledFor };
  }
  // n8n only sends it up to the end date; past that it is no longer "due soon".
  const status = today > endDate ? "skipped" : "pending";
  return { step: "due_soon_reminder", status, at: null, scheduledFor };
}

function overdueStep(
  endDate: string,
  today: string,
  latest: RecordedReminder | null,
): LifecycleStep {
  const current = currentOverdueReminderDate(endDate, today);
  if (latest === null || current === null || latest.reminderDate !== current) {
    // Nothing recorded for the reminder due now (or none is due yet).
    return {
      step: "overdue_reminder",
      status: "pending",
      at: null,
      scheduledFor: current ?? nextOverdueReminderDate(endDate, today),
    };
  }
  return {
    step: "overdue_reminder",
    status: latest.status,
    at: latest.at,
    // A failed reminder stays due today, since the next run retries it.
    scheduledFor: latest.status === "sent" ? nextOverdueReminderDate(endDate, today) : current,
  };
}

export function buildLoanLifecycle(input: LifecycleInput): LifecycleStep[] {
  const { startDate, endDate, today } = input;
  return [
    noticeStep("request_received", input.requestNotice),
    noticeStep("request_approved", input.approvalNotice),
    loanStartedStep(startDate, endDate, today, input.loanStartedReminder),
    dueSoonStep(endDate, today, input.dueSoonReminder),
    overdueStep(endDate, today, input.latestOverdueReminder),
  ];
}

async function findEvent(
  ctx: Pick<QueryCtx, "db">,
  idempotencyKey: string,
): Promise<RecordedEvent | null> {
  const event = await ctx.db
    .query("automationEvents")
    .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", idempotencyKey))
    .unique();
  return event === null ? null : { status: event.status, at: event._creationTime };
}

// Four point lookups by key and one indexed read for the newest overdue
// reminder: a fixed cost per loan, however many reminders it has had.
export async function loadLoanLifecycle(
  ctx: Pick<QueryCtx, "db">,
  loan: Pick<Doc<"loans">, "_id" | "startDate" | "endDate">,
  today: string,
): Promise<LifecycleStep[]> {
  const [requestNotice, approvalNotice, loanStartedReminder, dueSoonReminder, latestOverdue] =
    await Promise.all([
      findEvent(ctx, buildIdempotencyKey("request_notification", loan._id, "requested")),
      findEvent(ctx, buildIdempotencyKey("request_notification", loan._id, "approved")),
      findEvent(
        ctx,
        buildIdempotencyKey(
          "loan_started_reminder",
          loan._id,
          loanStartedReminderDate(loan.startDate),
        ),
      ),
      findEvent(
        ctx,
        buildIdempotencyKey("due_soon_reminder", loan._id, dueSoonReminderDate(loan.endDate)),
      ),
      ctx.db
        .query("automationEvents")
        .withIndex("by_loanId_and_type", (q) =>
          q.eq("loanId", loan._id).eq("type", "overdue_reminder"),
        )
        .order("desc")
        .first(),
    ]);

  const reminderDate =
    latestOverdue === null ? null : parseIdempotencyKey(latestOverdue.idempotencyKey)?.scope;
  const latestOverdueReminder =
    latestOverdue === null || reminderDate == null
      ? null
      : { status: latestOverdue.status, at: latestOverdue._creationTime, reminderDate };

  return buildLoanLifecycle({
    startDate: loan.startDate,
    endDate: loan.endDate,
    today,
    requestNotice,
    approvalNotice,
    loanStartedReminder,
    dueSoonReminder,
    latestOverdueReminder,
  });
}
