import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  env,
  internalAction,
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import {
  DUE_SOON_REMINDER_DAYS_BEFORE,
  LOAN_NOTIFICATION_EVENT,
  NOTIFICATION_MAX_ATTEMPTS,
  NOTIFICATION_RECIPIENT_BY_STATUS,
  NOTIFICATION_RETRY_DELAYS_MS,
  OVERDUE_REMINDER_FIRST_DAYS_AFTER,
  REMINDERS_BATCH_LIMIT,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  type AutomationEventStatus,
  type AutomationFailureReason,
  type AutomationEventType,
  type ReminderEventType,
} from "./lib/constants";
import { addDays, countDaysInclusive } from "./lib/dates";
import { signPayload } from "./lib/hmac";
import { buildIdempotencyKey, parseIdempotencyKey } from "./lib/idempotency";
import {
  currentOverdueReminderDate,
  dueSoonReminderDate,
  isReminderDateFor,
  loanStartedReminderDate,
} from "./lib/reminders";
import {
  automationEventStatusValidator,
  automationEventTypeValidator,
  automationFailureReasonValidator,
  loanStatusValidator,
  notificationRecipientRoleValidator,
  reminderEventTypeValidator,
} from "./lib/validators";

// Structured and PII-free: ids, statuses and outcomes only, never names,
// emails or tool names.
function logAutomation(fields: Record<string, string | number>): void {
  console.log(JSON.stringify(fields));
}

// Exactly what n8n needs to write the message, nothing more.
const notificationPayloadValidator = v.object({
  event: v.literal(LOAN_NOTIFICATION_EVENT),
  idempotencyKey: v.string(),
  loanId: v.id("loans"),
  status: loanStatusValidator,
  toolName: v.string(),
  startDate: v.string(),
  endDate: v.string(),
  recipient: v.object({
    role: notificationRecipientRoleValidator,
    name: v.string(),
    email: v.string(),
  }),
});

// First write wins: a retried write-back returns the existing record instead
// of creating a second one.
async function insertEventOnce(
  ctx: Pick<MutationCtx, "db">,
  event: {
    loanId: Id<"loans">;
    type: AutomationEventType;
    status: AutomationEventStatus;
    idempotencyKey: string;
  },
): Promise<{ created: boolean }> {
  const existing = await ctx.db
    .query("automationEvents")
    .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", event.idempotencyKey))
    .unique();
  if (existing !== null) {
    return { created: false };
  }
  await ctx.db.insert("automationEvents", event);
  return { created: true };
}

export const getNotificationPayload = internalQuery({
  args: { loanId: v.id("loans"), status: loanStatusValidator, idempotencyKey: v.string() },
  // Null means there is nothing to send: already delivered or given up on,
  // or the loan, tool or recipient no longer exists.
  returns: v.union(notificationPayloadValidator, v.null()),
  handler: async (ctx, { loanId, status, idempotencyKey }) => {
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", idempotencyKey))
      .unique();
    if (existing !== null) {
      return null;
    }

    const loan = await ctx.db.get("loans", loanId);
    if (loan === null) {
      return null;
    }
    const role = NOTIFICATION_RECIPIENT_BY_STATUS[status];
    const [tool, recipient] = await Promise.all([
      ctx.db.get("tools", loan.toolId),
      ctx.db.get("users", role === "lender" ? loan.lenderId : loan.borrowerId),
    ]);
    if (tool === null || recipient === null) {
      return null;
    }

    return {
      event: LOAN_NOTIFICATION_EVENT,
      idempotencyKey,
      loanId,
      status,
      toolName: tool.name,
      startDate: loan.startDate,
      endDate: loan.endDate,
      recipient: { role, name: recipient.name, email: recipient.email },
    };
  },
});

export const recordAutomationEvent = internalMutation({
  args: {
    loanId: v.id("loans"),
    type: automationEventTypeValidator,
    status: automationEventStatusValidator,
    idempotencyKey: v.string(),
  },
  returns: v.object({ created: v.boolean() }),
  handler: async (ctx, event) => insertEventOnce(ctx, event),
});

// One call per failed delivery attempt: the attempt goes to the error log,
// and the last one also settles the notification as failed.
export const recordNotificationFailure = internalMutation({
  args: {
    loanId: v.id("loans"),
    idempotencyKey: v.string(),
    attempt: v.number(),
    reason: automationFailureReasonValidator,
    httpStatus: v.optional(v.number()),
    willRetry: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, failure) => {
    await ctx.db.insert("automationFailures", { ...failure, type: "request_notification" });
    if (!failure.willRetry) {
      await insertEventOnce(ctx, {
        loanId: failure.loanId,
        type: "request_notification",
        status: "failed",
        idempotencyKey: failure.idempotencyKey,
      });
    }
    return null;
  },
});

// The write-back n8n calls after each reminder. The loan id arrives as a plain
// string from outside, so it is normalized here instead of trusting it to be
// a loan id, and the key's day must be one this loan's schedule produces.
// Null means there is no such reminder: unknown loan or off-schedule day.
export const recordReminderOutcome = internalMutation({
  args: {
    loanId: v.string(),
    type: reminderEventTypeValidator,
    status: automationEventStatusValidator,
    idempotencyKey: v.string(),
  },
  returns: v.union(v.object({ created: v.boolean() }), v.null()),
  handler: async (ctx, { loanId, type, status, idempotencyKey }) => {
    const normalizedId = ctx.db.normalizeId("loans", loanId);
    const loan = normalizedId === null ? null : await ctx.db.get("loans", normalizedId);
    const reminderDate = parseIdempotencyKey(idempotencyKey)?.scope;
    if (loan === null || reminderDate === undefined) {
      return null;
    }
    if (!isReminderDateFor(type, reminderDate, loan)) {
      return null;
    }

    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", idempotencyKey))
      .unique();
    if (existing !== null) {
      // "sent" is final: a retry that got through upgrades an earlier
      // failure, but a late failure report never hides a delivered reminder.
      if (existing.status === "failed" && status === "sent") {
        await ctx.db.patch("automationEvents", existing._id, { status });
      }
      return { created: false };
    }

    await ctx.db.insert("automationEvents", { loanId: loan._id, type, status, idempotencyKey });
    // Logged on the first report only: n8n retries its own HTTP call, so a
    // repeated "failed" for the same key is a replay, not a new attempt.
    // n8n already exhausted its retries, and the next daily run is what
    // tries again, so nothing is queued here.
    if (status === "failed") {
      await ctx.db.insert("automationFailures", {
        loanId: loan._id,
        type,
        idempotencyKey,
        attempt: 1,
        reason: "reported_by_n8n",
        willRetry: false,
      });
    }
    // The bell copy is written once per reminder, with the first outcome:
    // the borrower should hear about it in the app even if the email failed.
    // A loan returned between n8n's fetch and this write-back keeps the event
    // (the email did go out, and the audit trail should say so) but gets no
    // bell entry: telling someone who already gave the tool back that it is
    // late would be wrong.
    if (loan.status === "approved") {
      await ctx.db.insert("notifications", {
        recipientId: loan.borrowerId,
        loanId: loan._id,
        type,
      });
    }
    return { created: true };
  },
});

const reminderValidator = v.object({
  type: reminderEventTypeValidator,
  loanId: v.id("loans"),
  idempotencyKey: v.string(),
  toolName: v.string(),
  startDate: v.string(),
  endDate: v.string(),
  // Negative while the loan is still running: -1 means it is due tomorrow.
  daysPastDue: v.number(),
  borrower: v.object({ name: v.string(), email: v.string() }),
});

type Reminder = typeof reminderValidator.type;

// Builds the reminder for one loan, or null when it was already delivered or
// the tool or borrower no longer exists. A failed reminder is kept, so the
// next run retries it.
async function buildReminder(
  ctx: Pick<QueryCtx, "db">,
  loan: Doc<"loans">,
  type: ReminderEventType,
  reminderDate: string,
  today: string,
): Promise<Reminder | null> {
  const idempotencyKey = buildIdempotencyKey(type, loan._id, reminderDate);
  const recorded = await ctx.db
    .query("automationEvents")
    .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", idempotencyKey))
    .unique();
  if (recorded?.status === "sent") {
    return null;
  }
  const [tool, borrower] = await Promise.all([
    ctx.db.get("tools", loan.toolId),
    ctx.db.get("users", loan.borrowerId),
  ]);
  if (tool === null || borrower === null) {
    return null;
  }
  return {
    type,
    loanId: loan._id,
    idempotencyKey,
    toolName: tool.name,
    startDate: loan.startDate,
    endDate: loan.endDate,
    daysPastDue: countDaysInclusive(loan.endDate, today) - 1,
    borrower: { name: borrower.name, email: borrower.email },
  };
}

// The reminders due today, read through three ranges of the same index:
// - loan started: approved loans still running whose start day has come. A
//   loan approved after its start day's run is caught up by the next one.
// - due soon: approved loans ending today or tomorrow. The window covers the
//   end date too, so a run missed the day before still warns the borrower.
// - overdue: approved loans at least two days late, at the current two-day
//   reminder date (see currentOverdueReminderDate).
// Shared with the admin health check, which runs it for tomorrow to forecast
// the next run.
export async function collectDueReminders(
  ctx: Pick<QueryCtx, "db">,
  today: string,
): Promise<Reminder[]> {
  const reminders: Reminder[] = [];

  const runningLoans = ctx.db
    .query("loans")
    .withIndex("by_status_and_endDate", (q) => q.eq("status", "approved").gte("endDate", today));
  for await (const loan of runningLoans) {
    if (loan.startDate > today) continue;
    const reminder = await buildReminder(
      ctx,
      loan,
      "loan_started_reminder",
      loanStartedReminderDate(loan.startDate),
      today,
    );
    if (reminder !== null) reminders.push(reminder);
    if (reminders.length === REMINDERS_BATCH_LIMIT) {
      return reminders;
    }
  }

  const dueSoonLoans = ctx.db
    .query("loans")
    .withIndex("by_status_and_endDate", (q) =>
      q
        .eq("status", "approved")
        .gte("endDate", today)
        .lte("endDate", addDays(today, DUE_SOON_REMINDER_DAYS_BEFORE)),
    );
  for await (const loan of dueSoonLoans) {
    const reminder = await buildReminder(
      ctx,
      loan,
      "due_soon_reminder",
      dueSoonReminderDate(loan.endDate),
      today,
    );
    if (reminder !== null) reminders.push(reminder);
    if (reminders.length === REMINDERS_BATCH_LIMIT) {
      return reminders;
    }
  }

  const overdueLoans = ctx.db
    .query("loans")
    .withIndex("by_status_and_endDate", (q) =>
      q.eq("status", "approved").lte("endDate", addDays(today, -OVERDUE_REMINDER_FIRST_DAYS_AFTER)),
    );
  for await (const loan of overdueLoans) {
    const reminderDate = currentOverdueReminderDate(loan.endDate, today);
    if (reminderDate === null) continue;
    const reminder = await buildReminder(ctx, loan, "overdue_reminder", reminderDate, today);
    if (reminder !== null) reminders.push(reminder);
    if (reminders.length === REMINDERS_BATCH_LIMIT) break;
  }

  return reminders;
}

export const listDueReminders = internalQuery({
  args: { today: v.string() },
  returns: v.object({ date: v.string(), reminders: v.array(reminderValidator) }),
  handler: async (ctx, { today }) => ({
    date: today,
    reminders: await collectDueReminders(ctx, today),
  }),
});

type DeliveryResult =
  | { outcome: "delivered" }
  | { outcome: "retryable" | "rejected"; reason: "http_error"; httpStatus: number }
  | { outcome: "retryable"; reason: "network_error" };

// Only failures that may clear up on their own are retried: the network,
// n8n restarting (5xx) or throttling (429). Any other 4xx means the request
// itself is wrong (bad signature, unknown webhook) and would fail again.
async function deliver(url: string, body: string, secret: string): Promise<DeliveryResult> {
  const timestamp = String(Date.now());
  const signature = await signPayload(secret, timestamp, body);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [TIMESTAMP_HEADER]: timestamp,
        [SIGNATURE_HEADER]: signature,
      },
      body,
    });
    if (response.ok) {
      return { outcome: "delivered" };
    }
    const isRetryable = response.status >= 500 || response.status === 429;
    return {
      outcome: isRetryable ? "retryable" : "rejected",
      reason: "http_error",
      httpStatus: response.status,
    };
  } catch {
    // fetch only throws for network-level failures, which are worth retrying.
    return { outcome: "retryable", reason: "network_error" };
  }
}

export const sendLoanNotification = internalAction({
  args: {
    loanId: v.id("loans"),
    status: loanStatusValidator,
    // Omitted by the mutations; set by the action when it reschedules itself.
    attempt: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, { loanId, status, attempt = 1 }) => {
    const idempotencyKey = buildIdempotencyKey("request_notification", loanId, status);
    const payload: typeof notificationPayloadValidator.type | null = await ctx.runQuery(
      internal.automation.getNotificationPayload,
      { loanId, status, idempotencyKey },
    );
    if (payload === null) {
      logAutomation({ event: "notification_skipped", loanId, status });
      return null;
    }

    const recordFailure = async (
      failure: { reason: AutomationFailureReason; httpStatus?: number },
      willRetry: boolean,
    ) => {
      await ctx.runMutation(internal.automation.recordNotificationFailure, {
        loanId,
        idempotencyKey,
        attempt,
        willRetry,
        ...failure,
      });
      logAutomation({
        event: willRetry ? "notification_retry_scheduled" : "notification_recorded",
        loanId,
        status,
        outcome: "failed",
        reason: failure.reason,
        attempt,
      });
    };

    const url = env.N8N_WEBHOOK_URL;
    const secret = env.N8N_WEBHOOK_SECRET;
    if (!url || !secret) {
      logAutomation({ event: "notification_not_configured", loanId, status });
      await recordFailure({ reason: "not_configured" }, false);
      return null;
    }

    // Re-signed on every attempt, so a retry never carries a stale timestamp.
    const result = await deliver(url, JSON.stringify(payload), secret);
    if (result.outcome === "delivered") {
      await ctx.runMutation(internal.automation.recordAutomationEvent, {
        loanId,
        type: "request_notification",
        status: "sent",
        idempotencyKey,
      });
      logAutomation({ event: "notification_recorded", loanId, status, outcome: "sent", attempt });
      return null;
    }

    const { outcome, ...failure } = result;
    const willRetry = outcome === "retryable" && attempt < NOTIFICATION_MAX_ATTEMPTS;
    await recordFailure(failure, willRetry);
    if (willRetry) {
      await ctx.scheduler.runAfter(
        NOTIFICATION_RETRY_DELAYS_MS[attempt - 1],
        internal.automation.sendLoanNotification,
        { loanId, status, attempt: attempt + 1 },
      );
    }
    return null;
  },
});
