import { ConvexError, v, type Infer } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { collectDueReminders } from "./automation";
import { loadLoanActivity, loanActivityValidator, parseNotifiedStatus } from "./lib/activity";
import { requireAdmin } from "./lib/auth";
import {
  ADMIN_DASHBOARD_LOANS_LIMIT,
  ADMIN_LOANS_LIMIT,
  ADMIN_TOOLS_LIMIT,
  ADMIN_TOTALS_LIMIT,
  ADMIN_USERS_LIMIT,
  AUTOMATION_DETAILS_LIMIT,
  AUTOMATION_FAILURE_LOG_LIMIT,
  AUTOMATION_HEALTH_ROWS_LIMIT,
  DASHBOARD_WINDOW_DAYS,
  MAX_TIMEZONE_OFFSET_MINUTES,
  MIN_TIMEZONE_OFFSET_MINUTES,
  LOAN_AUTOMATION_LIMIT,
  MY_LISTINGS_LIMIT,
  NOTIFICATION_RECIPIENT_BY_STATUS,
  type ErrorCode,
} from "./lib/constants";
import { summarizeLoans } from "./lib/dashboard";
import { addDays, isIsoDate, isoDateAtOffset, startOfDayAtOffset } from "./lib/dates";
import { getCoverUrl, getImageUrls } from "./lib/images";
import { deactivateTool } from "./lib/listings";
import {
  automationDetailKindValidator,
  automationDetailOutcomeValidator,
  automationEventTypeValidator,
  automationFailureReasonValidator,
  loanStatusValidator,
  notificationRecipientRoleValidator,
  toolCategoryValidator,
  toolConditionValidator,
  userRoleValidator,
} from "./lib/validators";

// Moderation view. Owner names let an admin judge a listing; emails stay out
// because no admin action needs them.
export const listAllTools = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("tools"),
      name: v.string(),
      category: toolCategoryValidator,
      condition: toolConditionValidator,
      description: v.string(),
      // Photo URLs in the owner's order, cover first; never the storage ids.
      imageUrls: v.array(v.string()),
      // Null when the owner's profile was deleted; the listing still needs moderating.
      ownerName: v.union(v.string(), v.null()),
      isOwnerTrusted: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    await requireAdmin(ctx);

    const tools = await ctx.db
      .query("tools")
      .withIndex("by_isActive", (q) => q.eq("isActive", true))
      .order("desc")
      .take(ADMIN_TOOLS_LIMIT);

    return Promise.all(
      tools.map(async (tool) => {
        const owner = await ctx.db.get("users", tool.ownerId);
        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          imageUrls: await getImageUrls(ctx, tool),
          ownerName: owner?.name ?? null,
          isOwnerTrusted: owner?.isTrustedLender ?? false,
        };
      }),
    );
  },
});

// Same rules as an owner removing their own listing, so moderation can never
// pull a tool out from under an active loan.
export const removeAnyTool = mutation({
  args: { toolId: v.id("tools") },
  returns: v.null(),
  handler: async (ctx, { toolId }) => {
    await requireAdmin(ctx);
    const tool = await ctx.db.get("tools", toolId);
    if (tool === null || !tool.isActive) {
      throw new ConvexError({ code: "NOT_FOUND" satisfies ErrorCode });
    }

    await deactivateTool(ctx, toolId);
    return null;
  },
});

const adminLoanValidator = v.object({
  _id: v.id("loans"),
  requestedAt: v.number(),
  startDate: v.string(),
  endDate: v.string(),
  status: loanStatusValidator,
  // Null when the document was deleted; the loan history still matters.
  toolName: v.union(v.string(), v.null()),
  toolCategory: v.union(toolCategoryValidator, v.null()),
  toolImageUrl: v.union(v.string(), v.null()),
  borrowerName: v.union(v.string(), v.null()),
  lenderName: v.union(v.string(), v.null()),
  activity: v.array(loanActivityValidator),
});

// Names only: an admin reviewing loans needs to know who, never how to reach them.
async function toAdminLoans(ctx: QueryCtx, loans: Doc<"loans">[]) {
  return Promise.all(
    loans.map(async (loan) => {
      const [tool, borrower, lender, activity] = await Promise.all([
        ctx.db.get("tools", loan.toolId),
        ctx.db.get("users", loan.borrowerId),
        ctx.db.get("users", loan.lenderId),
        loadLoanActivity(ctx, loan._id),
      ]);
      return {
        _id: loan._id,
        requestedAt: loan._creationTime,
        startDate: loan.startDate,
        endDate: loan.endDate,
        status: loan.status,
        toolName: tool?.name ?? null,
        toolCategory: tool?.category ?? null,
        toolImageUrl: tool === null ? null : await getCoverUrl(ctx, tool),
        borrowerName: borrower?.name ?? null,
        lenderName: lender?.name ?? null,
        activity,
      };
    }),
  );
}

export const listAllLoans = query({
  args: { status: v.optional(loanStatusValidator) },
  returns: v.array(adminLoanValidator),
  handler: async (ctx, { status }) => {
    await requireAdmin(ctx);

    // The status index orders by end date, so a filtered list is sorted by it
    // instead of by creation; both put the most recent loans first.
    const loans =
      status === undefined
        ? await ctx.db.query("loans").order("desc").take(ADMIN_LOANS_LIMIT)
        : await ctx.db
            .query("loans")
            .withIndex("by_status_and_endDate", (q) => q.eq("status", status))
            .order("desc")
            .take(ADMIN_LOANS_LIMIT);

    return toAdminLoans(ctx, loans);
  },
});

// Everything an admin needs to decide on the Trusted Lender badge. Email and
// Clerk id stay out: neither is needed for that decision.
export const listUsers = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("users"),
      name: v.string(),
      role: userRoleValidator,
      isTrustedLender: v.boolean(),
      activeListings: v.number(),
      memberSince: v.number(),
    }),
  ),
  handler: async (ctx) => {
    await requireAdmin(ctx);

    const users = await ctx.db.query("users").order("desc").take(ADMIN_USERS_LIMIT);

    return Promise.all(
      users.map(async (user) => {
        // Bounded like "My listings": the count is a hint for the admin, not an audit.
        const listings = await ctx.db
          .query("tools")
          .withIndex("by_ownerId_and_isActive", (q) =>
            q.eq("ownerId", user._id).eq("isActive", true),
          )
          .take(MY_LISTINGS_LIMIT);
        return {
          _id: user._id,
          name: user.name,
          role: user.role,
          isTrustedLender: user.isTrustedLender,
          activeListings: listings.length,
          memberSince: user._creationTime,
        };
      }),
    );
  },
});

export const setTrustedLender = mutation({
  args: { userId: v.id("users"), isTrusted: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { userId, isTrusted }) => {
    await requireAdmin(ctx);
    const user = await ctx.db.get("users", userId);
    if (user === null) {
      throw new ConvexError({ code: "NOT_FOUND" satisfies ErrorCode });
    }

    await ctx.db.patch("users", userId, { isTrustedLender: isTrusted });
    return null;
  },
});

function isValidTimezoneOffset(minutes: number): boolean {
  return (
    Number.isInteger(minutes) &&
    minutes >= MIN_TIMEZONE_OFFSET_MINUTES &&
    minutes <= MAX_TIMEZONE_OFFSET_MINUTES
  );
}

// Same "one extra row" trick as takeBounded, for the overview totals.
const totalValidator = v.object({ count: v.number(), isCapped: v.boolean() });

async function countUpTo<T>(rows: Promise<T[]>) {
  const page = await rows;
  return {
    count: Math.min(page.length, ADMIN_TOTALS_LIMIT),
    isCapped: page.length > ADMIN_TOTALS_LIMIT,
  };
}

// One extra row tells a full page apart from a truncated one.
async function takeBounded<T>(rows: Promise<T[]>) {
  const page = await rows;
  return {
    rows: page.slice(0, ADMIN_DASHBOARD_LOANS_LIMIT),
    isTruncated: page.length > ADMIN_DASHBOARD_LOANS_LIMIT,
  };
}

async function getToolCategories(ctx: QueryCtx, loans: Doc<"loans">[]) {
  const toolIds = [...new Set(loans.map((loan) => loan.toolId))];
  const tools = await Promise.all(toolIds.map((toolId) => ctx.db.get("tools", toolId)));
  return new Map<Id<"tools">, Doc<"tools">["category"]>(
    tools.flatMap((tool) => (tool === null ? [] : [[tool._id, tool.category] as const])),
  );
}

// Aggregates only: the overview needs counts and averages, never who borrowed
// what. "Today" and the time zone come from the admin's browser because a
// query must not read the clock and the server has no time zone of its own.
export const getDashboard = query({
  args: { today: v.string(), timezoneOffsetMinutes: v.number() },
  returns: v.object({
    windowStart: v.string(),
    requestCount: v.number(),
    averageLoanDays: v.union(v.number(), v.null()),
    approvalRate: v.union(v.number(), v.null()),
    averageReturnRating: v.union(v.number(), v.null()),
    requestsPerDay: v.array(v.object({ date: v.string(), count: v.number() })),
    loansByCategory: v.array(v.object({ category: toolCategoryValidator, count: v.number() })),
    loansByStatus: v.array(v.object({ status: loanStatusValidator, count: v.number() })),
    pendingCount: v.number(),
    activeCount: v.number(),
    overdueCount: v.number(),
    totals: v.object({
      members: totalValidator,
      listings: totalValidator,
      loans: totalValidator,
    }),
    isTruncated: v.boolean(),
  }),
  handler: async (ctx, { today, timezoneOffsetMinutes }) => {
    await requireAdmin(ctx);
    if (!isIsoDate(today) || !isValidTimezoneOffset(timezoneOffsetMinutes)) {
      throw new ConvexError({ code: "INVALID_INPUT" satisfies ErrorCode });
    }

    const windowStart = addDays(today, -(DASHBOARD_WINDOW_DAYS - 1));
    const windowStartMs = startOfDayAtOffset(windowStart, timezoneOffsetMinutes);
    const [recent, pending, ongoing, overdue, members, listings, loans] = await Promise.all([
      takeBounded(
        ctx.db
          .query("loans")
          .withIndex("by_creation_time", (q) => q.gte("_creationTime", windowStartMs))
          .order("desc")
          .take(ADMIN_DASHBOARD_LOANS_LIMIT + 1),
      ),
      takeBounded(
        ctx.db
          .query("loans")
          .withIndex("by_status_and_endDate", (q) => q.eq("status", "requested"))
          .take(ADMIN_DASHBOARD_LOANS_LIMIT + 1),
      ),
      takeBounded(
        ctx.db
          .query("loans")
          .withIndex("by_status_and_endDate", (q) =>
            q.eq("status", "approved").gte("endDate", today),
          )
          .take(ADMIN_DASHBOARD_LOANS_LIMIT + 1),
      ),
      takeBounded(
        ctx.db
          .query("loans")
          .withIndex("by_status_and_endDate", (q) =>
            q.eq("status", "approved").lt("endDate", today),
          )
          .take(ADMIN_DASHBOARD_LOANS_LIMIT + 1),
      ),
      countUpTo(ctx.db.query("users").take(ADMIN_TOTALS_LIMIT + 1)),
      countUpTo(
        ctx.db
          .query("tools")
          .withIndex("by_isActive", (q) => q.eq("isActive", true))
          .take(ADMIN_TOTALS_LIMIT + 1),
      ),
      countUpTo(ctx.db.query("loans").take(ADMIN_TOTALS_LIMIT + 1)),
    ]);

    const categories = await getToolCategories(ctx, recent.rows);
    const summary = summarizeLoans(
      recent.rows.map((loan) => ({
        requestedDate: isoDateAtOffset(loan._creationTime, timezoneOffsetMinutes),
        startDate: loan.startDate,
        endDate: loan.endDate,
        status: loan.status,
        returnRating: loan.returnRating,
        category: categories.get(loan.toolId) ?? null,
      })),
      today,
      DASHBOARD_WINDOW_DAYS,
    );

    return {
      ...summary,
      pendingCount: pending.rows.length,
      // Approved loans that have not ended yet include upcoming ones.
      activeCount: ongoing.rows.filter((loan) => loan.startDate <= today).length,
      overdueCount: overdue.rows.length,
      totals: { members, listings, loans },
      isTruncated: [recent, pending, ongoing, overdue].some((result) => result.isTruncated),
    };
  },
});

// The loans behind one overview number. Each kind reads the same index range
// as getDashboard, so the list matches the card it was opened from.
function readDashboardLoans(
  ctx: QueryCtx,
  detail: DashboardDetail,
  today: string,
  timezoneOffsetMinutes: number,
) {
  const limit = ADMIN_DASHBOARD_LOANS_LIMIT + 1;
  switch (detail.kind) {
    case "pending":
      return ctx.db
        .query("loans")
        .withIndex("by_status_and_endDate", (q) => q.eq("status", "requested"))
        .take(limit);
    case "active":
      return ctx.db
        .query("loans")
        .withIndex("by_status_and_endDate", (q) => q.eq("status", "approved").gte("endDate", today))
        .take(limit);
    case "overdue":
      return ctx.db
        .query("loans")
        .withIndex("by_status_and_endDate", (q) => q.eq("status", "approved").lt("endDate", today))
        .take(limit);
    case "requested_on":
      return ctx.db
        .query("loans")
        .withIndex("by_creation_time", (q) =>
          q
            .gte("_creationTime", startOfDayAtOffset(detail.date, timezoneOffsetMinutes))
            .lt(
              "_creationTime",
              startOfDayAtOffset(addDays(detail.date, 1), timezoneOffsetMinutes),
            ),
        )
        .order("desc")
        .take(limit);
  }
}

const dashboardDetailValidator = v.union(
  v.object({ kind: v.literal("pending") }),
  v.object({ kind: v.literal("active") }),
  v.object({ kind: v.literal("overdue") }),
  v.object({ kind: v.literal("requested_on"), date: v.string() }),
);

type DashboardDetail = Infer<typeof dashboardDetailValidator>;

export const listDashboardLoans = query({
  args: {
    today: v.string(),
    timezoneOffsetMinutes: v.number(),
    detail: dashboardDetailValidator,
  },
  returns: v.object({ loans: v.array(adminLoanValidator), isTruncated: v.boolean() }),
  handler: async (ctx, { today, timezoneOffsetMinutes, detail }) => {
    await requireAdmin(ctx);
    if (
      !isIsoDate(today) ||
      !isValidTimezoneOffset(timezoneOffsetMinutes) ||
      (detail.kind === "requested_on" && !isIsoDate(detail.date))
    ) {
      throw new ConvexError({ code: "INVALID_INPUT" satisfies ErrorCode });
    }

    const read = await takeBounded(readDashboardLoans(ctx, detail, today, timezoneOffsetMinutes));
    // Approved loans that have not ended yet include upcoming ones.
    const loans =
      detail.kind === "active" ? read.rows.filter((loan) => loan.startDate <= today) : read.rows;

    return {
      loans: await toAdminLoans(ctx, loans.slice(0, ADMIN_LOANS_LIMIT)),
      isTruncated: read.isTruncated || loans.length > ADMIN_LOANS_LIMIT,
    };
  },
});

// The automation rows the health check summarizes: final outcomes and failed
// attempts from the overview window, newest first. Shared by the counts and
// by the details behind each count, so both always agree.
async function readAutomationWindow(ctx: QueryCtx, today: string, timezoneOffsetMinutes: number) {
  const windowStartMs = startOfDayAtOffset(
    addDays(today, -(DASHBOARD_WINDOW_DAYS - 1)),
    timezoneOffsetMinutes,
  );
  const limit = AUTOMATION_HEALTH_ROWS_LIMIT + 1;
  const [eventPage, failurePage] = await Promise.all([
    ctx.db
      .query("automationEvents")
      .withIndex("by_creation_time", (q) => q.gte("_creationTime", windowStartMs))
      .order("desc")
      .take(limit),
    ctx.db
      .query("automationFailures")
      .withIndex("by_creation_time", (q) => q.gte("_creationTime", windowStartMs))
      .order("desc")
      .take(limit),
  ]);
  const events = eventPage.slice(0, AUTOMATION_HEALTH_ROWS_LIMIT);
  const failures = failurePage.slice(0, AUTOMATION_HEALTH_ROWS_LIMIT);
  return {
    events,
    failures,
    isTruncated: eventPage.length > events.length || failurePage.length > failures.length,
  };
}

// A notification is queued while its latest attempt asked for a retry and no
// final outcome exists yet. Failures arrive newest first, so the first one
// seen per key is its latest attempt.
async function findQueuedFailures(ctx: QueryCtx, failures: Doc<"automationFailures">[]) {
  const latestFailureByKey = new Map<string, Doc<"automationFailures">>();
  for (const failure of failures) {
    if (!latestFailureByKey.has(failure.idempotencyKey)) {
      latestFailureByKey.set(failure.idempotencyKey, failure);
    }
  }
  const retrying = [...latestFailureByKey.values()].filter((failure) => failure.willRetry);
  const outcomes = await Promise.all(
    retrying.map((failure) =>
      ctx.db
        .query("automationEvents")
        .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", failure.idempotencyKey))
        .unique(),
    ),
  );
  return retrying.filter((_, index) => outcomes[index] === null);
}

function isReminderSentSince(event: Doc<"automationEvents">, sinceMs: number): boolean {
  return (
    event.type !== "request_notification" &&
    event.status === "sent" &&
    event._creationTime >= sinceMs
  );
}

// Delivery health for the overview. Counts cover the same window as the loan
// activity; "today" and the time zone come from the browser for the same
// reason as getDashboard. The error log names the tool so an admin can find
// the loan, but no recipient data: an admin only needs to see that delivery
// broke and why.
export const getAutomationHealth = query({
  args: { today: v.string(), timezoneOffsetMinutes: v.number() },
  returns: v.object({
    deliveredCount: v.number(),
    // Notifications whose last attempt failed and that have a retry scheduled.
    queuedCount: v.number(),
    // Final failures: nothing will retry these on its own.
    failedCount: v.number(),
    failedAttemptCount: v.number(),
    remindersSentToday: v.number(),
    // A forecast from today's data: tomorrow's run may also pick up loans
    // approved in the meantime.
    remindersDueTomorrow: v.number(),
    recentFailures: v.array(
      v.object({
        _id: v.id("automationFailures"),
        failedAt: v.number(),
        type: automationEventTypeValidator,
        attempt: v.number(),
        reason: automationFailureReasonValidator,
        httpStatus: v.union(v.number(), v.null()),
        willRetry: v.boolean(),
        toolName: v.union(v.string(), v.null()),
      }),
    ),
    isTruncated: v.boolean(),
  }),
  handler: async (ctx, { today, timezoneOffsetMinutes }) => {
    await requireAdmin(ctx);
    if (!isIsoDate(today) || !isValidTimezoneOffset(timezoneOffsetMinutes)) {
      throw new ConvexError({ code: "INVALID_INPUT" satisfies ErrorCode });
    }

    const todayStartMs = startOfDayAtOffset(today, timezoneOffsetMinutes);
    const [{ events, failures, isTruncated }, dueTomorrow] = await Promise.all([
      readAutomationWindow(ctx, today, timezoneOffsetMinutes),
      collectDueReminders(ctx, addDays(today, 1)),
    ]);
    const queued = await findQueuedFailures(ctx, failures);

    const recentFailures = await Promise.all(
      failures.slice(0, AUTOMATION_FAILURE_LOG_LIMIT).map(async (failure) => {
        const loan = await ctx.db.get("loans", failure.loanId);
        const tool = loan === null ? null : await ctx.db.get("tools", loan.toolId);
        return {
          _id: failure._id,
          failedAt: failure._creationTime,
          type: failure.type,
          attempt: failure.attempt,
          reason: failure.reason,
          httpStatus: failure.httpStatus ?? null,
          willRetry: failure.willRetry,
          toolName: tool?.name ?? null,
        };
      }),
    );

    return {
      deliveredCount: events.filter((event) => event.status === "sent").length,
      queuedCount: queued.length,
      failedCount: events.filter((event) => event.status === "failed").length,
      failedAttemptCount: failures.length,
      remindersSentToday: events.filter((event) => isReminderSentSince(event, todayStartMs)).length,
      remindersDueTomorrow: dueTomorrow.length,
      recentFailures,
      isTruncated,
    };
  },
});

const automationDetailValidator = v.object({
  id: v.string(),
  loanId: v.id("loans"),
  type: automationEventTypeValidator,
  outcome: automationDetailOutcomeValidator,
  // When it went out or failed; null for a reminder that is still due.
  at: v.union(v.number(), v.null()),
  // The status change that triggered a notification; null for reminders,
  // which the daily run triggers.
  notifiedStatus: v.union(loanStatusValidator, v.null()),
  recipientRole: notificationRecipientRoleValidator,
  // Null when the recipient's profile was deleted.
  recipientName: v.union(v.string(), v.null()),
  toolName: v.union(v.string(), v.null()),
  // Null when the loan itself is gone.
  startDate: v.union(v.string(), v.null()),
  endDate: v.union(v.string(), v.null()),
  failure: v.union(
    v.object({
      attempt: v.number(),
      reason: automationFailureReasonValidator,
      httpStatus: v.union(v.number(), v.null()),
      willRetry: v.boolean(),
    }),
    v.null(),
  ),
});

type AutomationDetail = Infer<typeof automationDetailValidator>;

// Who an automation went to and what it was about. Names only: the admin
// sees who was told, never the contact details the message went to.
async function describeAutomation(
  ctx: QueryCtx,
  row: Pick<Doc<"automationEvents">, "loanId" | "type" | "idempotencyKey">,
): Promise<Omit<AutomationDetail, "id" | "outcome" | "at" | "failure">> {
  const notifiedStatus = parseNotifiedStatus(row.idempotencyKey);
  const recipientRole =
    notifiedStatus === null ? "borrower" : NOTIFICATION_RECIPIENT_BY_STATUS[notifiedStatus];
  const loan = await ctx.db.get("loans", row.loanId);
  const [tool, recipient] =
    loan === null
      ? [null, null]
      : await Promise.all([
          ctx.db.get("tools", loan.toolId),
          ctx.db.get("users", recipientRole === "lender" ? loan.lenderId : loan.borrowerId),
        ]);
  return {
    loanId: row.loanId,
    type: row.type,
    notifiedStatus,
    recipientRole,
    recipientName: recipient?.name ?? null,
    toolName: tool?.name ?? null,
    startDate: loan?.startDate ?? null,
    endDate: loan?.endDate ?? null,
  };
}

async function describeEvent(
  ctx: QueryCtx,
  event: Doc<"automationEvents">,
): Promise<AutomationDetail> {
  return {
    ...(await describeAutomation(ctx, event)),
    id: event._id,
    outcome: event.status,
    at: event._creationTime,
    failure: null,
  };
}

async function describeFailure(
  ctx: QueryCtx,
  failure: Doc<"automationFailures">,
  outcome: "failed" | "queued",
): Promise<AutomationDetail> {
  return {
    ...(await describeAutomation(ctx, failure)),
    id: failure._id,
    outcome,
    at: failure._creationTime,
    failure: {
      attempt: failure.attempt,
      reason: failure.reason,
      httpStatus: failure.httpStatus ?? null,
      willRetry: failure.willRetry,
    },
  };
}

// The rows behind one automation health count, read the same way as
// getAutomationHealth so the list always matches the card it opened from.
export const listAutomationDetails = query({
  args: {
    today: v.string(),
    timezoneOffsetMinutes: v.number(),
    kind: automationDetailKindValidator,
  },
  returns: v.object({ items: v.array(automationDetailValidator), isTruncated: v.boolean() }),
  handler: async (ctx, { today, timezoneOffsetMinutes, kind }) => {
    await requireAdmin(ctx);
    if (!isIsoDate(today) || !isValidTimezoneOffset(timezoneOffsetMinutes)) {
      throw new ConvexError({ code: "INVALID_INPUT" satisfies ErrorCode });
    }

    if (kind === "reminders_tomorrow") {
      const reminders = await collectDueReminders(ctx, addDays(today, 1));
      return {
        items: reminders.slice(0, AUTOMATION_DETAILS_LIMIT).map((reminder) => ({
          id: reminder.idempotencyKey,
          loanId: reminder.loanId,
          type: reminder.type,
          outcome: "scheduled" as const,
          at: null,
          notifiedStatus: null,
          recipientRole: "borrower" as const,
          recipientName: reminder.borrower.name,
          toolName: reminder.toolName,
          startDate: reminder.startDate,
          endDate: reminder.endDate,
          failure: null,
        })),
        isTruncated: reminders.length > AUTOMATION_DETAILS_LIMIT,
      };
    }

    const { events, failures, isTruncated } = await readAutomationWindow(
      ctx,
      today,
      timezoneOffsetMinutes,
    );
    const todayStartMs = startOfDayAtOffset(today, timezoneOffsetMinutes);
    const matchingEvents = {
      delivered: events.filter((event) => event.status === "sent"),
      failed: events.filter((event) => event.status === "failed"),
      reminders_today: events.filter((event) => isReminderSentSince(event, todayStartMs)),
    };
    // Only the requested kind is described, so the other lists cost no reads.
    const loaders =
      kind === "queued"
        ? (await findQueuedFailures(ctx, failures)).map(
            (failure) => () => describeFailure(ctx, failure, "queued"),
          )
        : kind === "failed_attempts"
          ? failures.map((failure) => () => describeFailure(ctx, failure, "failed"))
          : matchingEvents[kind].map((event) => () => describeEvent(ctx, event));

    return {
      items: await Promise.all(loaders.slice(0, AUTOMATION_DETAILS_LIMIT).map((load) => load())),
      isTruncated: isTruncated || loaders.length > AUTOMATION_DETAILS_LIMIT,
    };
  },
});

// Every automation event of one loan, newest first, for the dialog behind a
// loan card's notification button. Same shape as the health details, so both
// dialogs describe a message the same way.
export const listLoanAutomation = query({
  args: { loanId: v.id("loans") },
  returns: v.object({ items: v.array(automationDetailValidator), isTruncated: v.boolean() }),
  handler: async (ctx, { loanId }) => {
    await requireAdmin(ctx);
    const events = await ctx.db
      .query("automationEvents")
      .withIndex("by_loanId", (q) => q.eq("loanId", loanId))
      .order("desc")
      .take(LOAN_AUTOMATION_LIMIT + 1);
    return {
      items: await Promise.all(
        events.slice(0, LOAN_AUTOMATION_LIMIT).map((event) => describeEvent(ctx, event)),
      ),
      isTruncated: events.length > LOAN_AUTOMATION_LIMIT,
    };
  },
});
