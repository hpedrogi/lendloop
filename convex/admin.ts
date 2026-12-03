import { ConvexError, v, type Infer } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import {
  ADMIN_DASHBOARD_LOANS_LIMIT,
  ADMIN_LOANS_LIMIT,
  ADMIN_TOOLS_LIMIT,
  ADMIN_USERS_LIMIT,
  DASHBOARD_WINDOW_DAYS,
  MAX_TIMEZONE_OFFSET_MINUTES,
  MIN_TIMEZONE_OFFSET_MINUTES,
  MY_LISTINGS_LIMIT,
  type ErrorCode,
} from "./lib/constants";
import { summarizeLoans } from "./lib/dashboard";
import { addDays, isIsoDate, isoDateAtOffset, startOfDayAtOffset } from "./lib/dates";
import { deactivateTool } from "./lib/listings";
import {
  loanStatusValidator,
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
  borrowerName: v.union(v.string(), v.null()),
  lenderName: v.union(v.string(), v.null()),
});

// Names only: an admin reviewing loans needs to know who, never how to reach them.
async function toAdminLoans(ctx: QueryCtx, loans: Doc<"loans">[]) {
  return Promise.all(
    loans.map(async (loan) => {
      const [tool, borrower, lender] = await Promise.all([
        ctx.db.get("tools", loan.toolId),
        ctx.db.get("users", loan.borrowerId),
        ctx.db.get("users", loan.lenderId),
      ]);
      return {
        _id: loan._id,
        requestedAt: loan._creationTime,
        startDate: loan.startDate,
        endDate: loan.endDate,
        status: loan.status,
        toolName: tool?.name ?? null,
        toolCategory: tool?.category ?? null,
        borrowerName: borrower?.name ?? null,
        lenderName: lender?.name ?? null,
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
    isTruncated: v.boolean(),
  }),
  handler: async (ctx, { today, timezoneOffsetMinutes }) => {
    await requireAdmin(ctx);
    if (!isIsoDate(today) || !isValidTimezoneOffset(timezoneOffsetMinutes)) {
      throw new ConvexError({ code: "INVALID_INPUT" satisfies ErrorCode });
    }

    const windowStart = addDays(today, -(DASHBOARD_WINDOW_DAYS - 1));
    const windowStartMs = startOfDayAtOffset(windowStart, timezoneOffsetMinutes);
    const [recent, pending, ongoing, overdue] = await Promise.all([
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
