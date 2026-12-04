import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { loadLoanActivity, loanActivityValidator } from "./lib/activity";
import { requireUser } from "./lib/auth";
import { getCoverUrl } from "./lib/images";
import { lifecycleStepValidator, loadLoanLifecycle } from "./lib/lifecycle";
import { hasApprovedLoanOverlapping } from "./lib/availability";
import { loadTrustedLenderFlags } from "./lib/trust";
import {
  BOOKED_RANGES_LIMIT,
  BORROWER_HISTORY_LIMIT,
  INCOMING_REQUESTS_LIMIT,
  LENT_ITEMS_LIMIT,
  MY_REQUESTS_LIMIT,
  MY_REQUESTS_STATUSES,
  type ErrorCode,
} from "./lib/constants";
import { earliestBookableDate, isIsoDate, isValidDateRange } from "./lib/dates";
import { normalizeReturnFeedback } from "./lib/feedback";
import { notifyLoanStatusChange } from "./lib/notifications";
import { assertLoanTransition } from "./lib/transitions";
import { loanStatusValidator, toolCategoryValidator } from "./lib/validators";

export const requestLoan = mutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  returns: v.id("loans"),
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const borrower = await requireUser(ctx);
    if (!isValidDateRange(startDate, endDate) || startDate < earliestBookableDate(Date.now())) {
      throw new ConvexError({ code: "INVALID_INPUT" satisfies ErrorCode });
    }

    // Inactive listings are reported as missing so removed tools cannot be probed.
    const tool = await ctx.db.get("tools", toolId);
    if (tool === null || !tool.isActive) {
      throw new ConvexError({ code: "NOT_FOUND" satisfies ErrorCode });
    }
    if (tool.ownerId === borrower._id) {
      throw new ConvexError({ code: "FORBIDDEN" satisfies ErrorCode });
    }
    if (await hasApprovedLoanOverlapping(ctx, toolId, { startDate, endDate })) {
      throw new ConvexError({ code: "DATE_CONFLICT" satisfies ErrorCode });
    }

    // The lender is copied from the tool, never from the client, so the
    // owner's "Incoming requests" view can query loans by index.
    const loanId = await ctx.db.insert("loans", {
      toolId,
      borrowerId: borrower._id,
      lenderId: tool.ownerId,
      startDate,
      endDate,
      status: "requested",
    });
    await notifyLoanStatusChange(
      ctx,
      { _id: loanId, borrowerId: borrower._id, lenderId: tool.ownerId },
      "requested",
    );
    return loanId;
  },
});

// Feeds the borrow calendar so booked days can be shown and blocked before a
// request is sent. Only the dates leave the server: who borrowed the tool is
// none of the caller's business. `from` comes from the client because a query
// cannot read the clock; it only trims past loans, never grants access.
export const listBookedRanges = query({
  args: { toolId: v.id("tools"), from: v.string() },
  returns: v.array(v.object({ startDate: v.string(), endDate: v.string() })),
  handler: async (ctx, { toolId, from }) => {
    await requireUser(ctx);
    if (!isIsoDate(from)) {
      throw new ConvexError({ code: "INVALID_INPUT" satisfies ErrorCode });
    }

    // Same rule as requestLoan: removed listings are reported as missing.
    const tool = await ctx.db.get("tools", toolId);
    if (tool === null || !tool.isActive) {
      throw new ConvexError({ code: "NOT_FOUND" satisfies ErrorCode });
    }

    const approvedLoans = ctx.db
      .query("loans")
      .withIndex("by_toolId_and_status", (q) => q.eq("toolId", toolId).eq("status", "approved"));
    const ranges: { startDate: string; endDate: string }[] = [];
    for await (const { startDate, endDate } of approvedLoans) {
      if (endDate >= from) {
        ranges.push({ startDate, endDate });
      }
      if (ranges.length === BOOKED_RANGES_LIMIT) {
        break;
      }
    }
    return ranges;
  },
});

// The borrower's own pending and approved loans: what they are waiting for or
// holding right now. Finished and refused ones are left out, since the screen
// has nothing to show for them. The borrower comes from the identity, so a
// caller can never list someone else's loans. Only the lender's Trusted
// Lender badge is shown; who they are stays out until a feature needs it.
export const listMyRequests = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("loans"),
      // When the request was sent: the loan document's creation time.
      requestedAt: v.number(),
      approvedAt: v.union(v.number(), v.null()),
      startDate: v.string(),
      endDate: v.string(),
      status: loanStatusValidator,
      // Null when the tool document was deleted; the loan still matters.
      toolName: v.union(v.string(), v.null()),
      toolCategory: v.union(toolCategoryValidator, v.null()),
      toolImageUrl: v.union(v.string(), v.null()),
      isLenderTrusted: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    const borrower = await requireUser(ctx);

    const byStatus = await Promise.all(
      MY_REQUESTS_STATUSES.map((status) =>
        ctx.db
          .query("loans")
          .withIndex("by_borrowerId_and_status", (q) =>
            q.eq("borrowerId", borrower._id).eq("status", status),
          )
          .order("desc")
          .take(MY_REQUESTS_LIMIT),
      ),
    );
    const loans = byStatus
      .flat()
      .sort((a, b) => b._creationTime - a._creationTime)
      .slice(0, MY_REQUESTS_LIMIT);

    const isLenderTrusted = await loadTrustedLenderFlags(
      ctx,
      loans.map((loan) => loan.lenderId),
    );

    return Promise.all(
      loans.map(async (loan) => {
        const tool = await ctx.db.get("tools", loan.toolId);
        // Only the cover's serving URL leaves the query, never the storage ids.
        const toolImageUrl = tool === null ? null : await getCoverUrl(ctx, tool);
        return {
          _id: loan._id,
          requestedAt: loan._creationTime,
          approvedAt: loan.approvedAt ?? null,
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
          toolName: tool?.name ?? null,
          toolCategory: tool?.category ?? null,
          toolImageUrl,
          isLenderTrusted: isLenderTrusted.get(loan.lenderId) ?? false,
        };
      }),
    );
  },
});

// Requests on the caller's tools. The borrower's name is what the lender
// needs to decide; their email stays out because notifications go via n8n.
export const listIncomingRequests = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("loans"),
      requestedAt: v.number(),
      startDate: v.string(),
      endDate: v.string(),
      status: loanStatusValidator,
      toolName: v.union(v.string(), v.null()),
      toolCategory: v.union(toolCategoryValidator, v.null()),
      toolImageUrl: v.union(v.string(), v.null()),
      borrowerName: v.union(v.string(), v.null()),
      isBorrowerTrusted: v.boolean(),
      activity: v.array(loanActivityValidator),
    }),
  ),
  handler: async (ctx) => {
    const lender = await requireUser(ctx);

    const loans = await ctx.db
      .query("loans")
      .withIndex("by_lenderId", (q) => q.eq("lenderId", lender._id))
      .order("desc")
      .take(INCOMING_REQUESTS_LIMIT);

    return Promise.all(
      loans.map(async (loan) => {
        const [tool, borrower, activity] = await Promise.all([
          ctx.db.get("tools", loan.toolId),
          ctx.db.get("users", loan.borrowerId),
          loadLoanActivity(ctx, loan._id),
        ]);
        // Only the cover's serving URL leaves the query, never the storage ids.
        const toolImageUrl = tool === null ? null : await getCoverUrl(ctx, tool);
        return {
          _id: loan._id,
          requestedAt: loan._creationTime,
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
          toolName: tool?.name ?? null,
          toolCategory: tool?.category ?? null,
          toolImageUrl,
          borrowerName: borrower?.name ?? null,
          // The lender decides on the request, so the badge is about who is asking.
          isBorrowerTrusted: borrower?.isTrustedLender ?? false,
          activity,
        };
      }),
    );
  },
});

// The caller's tools that are out right now, with each loan's automation
// timeline. `today` comes from the client because a query cannot read the
// clock; it only decides which reminders are due, never what is returned.
export const listMyLentItems = query({
  args: { today: v.string() },
  returns: v.array(
    v.object({
      _id: v.id("loans"),
      startDate: v.string(),
      endDate: v.string(),
      toolName: v.union(v.string(), v.null()),
      toolCategory: v.union(toolCategoryValidator, v.null()),
      toolImageUrl: v.union(v.string(), v.null()),
      borrowerName: v.union(v.string(), v.null()),
      lifecycle: v.array(lifecycleStepValidator),
    }),
  ),
  handler: async (ctx, { today }) => {
    const lender = await requireUser(ctx);
    if (!isIsoDate(today)) {
      throw new ConvexError({ code: "INVALID_INPUT" satisfies ErrorCode });
    }

    const loans = await ctx.db
      .query("loans")
      .withIndex("by_lenderId_and_status", (q) =>
        q.eq("lenderId", lender._id).eq("status", "approved"),
      )
      .order("desc")
      .take(LENT_ITEMS_LIMIT);

    return Promise.all(
      loans.map(async (loan) => {
        const [tool, borrower, lifecycle] = await Promise.all([
          ctx.db.get("tools", loan.toolId),
          ctx.db.get("users", loan.borrowerId),
          loadLoanLifecycle(ctx, loan, today),
        ]);
        // Only the cover's serving URL leaves the query, never the storage ids.
        const toolImageUrl = tool === null ? null : await getCoverUrl(ctx, tool);
        return {
          _id: loan._id,
          startDate: loan.startDate,
          endDate: loan.endDate,
          toolName: tool?.name ?? null,
          toolCategory: tool?.category ?? null,
          toolImageUrl,
          borrowerName: borrower?.name ?? null,
          lifecycle,
        };
      }),
    );
  },
});

// Only the lender acts on a request: the borrower asking for a tool must not
// be able to approve it, and nobody else is involved.
async function requireLenderLoan(
  ctx: Pick<QueryCtx, "db">,
  lender: Doc<"users">,
  loanId: Id<"loans">,
): Promise<Doc<"loans">> {
  const loan = await ctx.db.get("loans", loanId);
  if (loan === null) {
    throw new ConvexError({ code: "NOT_FOUND" satisfies ErrorCode });
  }
  if (loan.lenderId !== lender._id) {
    throw new ConvexError({ code: "FORBIDDEN" satisfies ErrorCode });
  }
  return loan;
}

// What a lender sees about someone asking for their tool. The loan id is the
// proof of the relationship: only the lender of that loan may look, so no one
// can browse arbitrary members. The history spans every lender, to show a
// track record, but keeps only category, dates, status and the return
// feedback: other neighbors' tools and identities stay private. Email stays out; contact goes via n8n.
export const getBorrowerProfile = query({
  args: { loanId: v.id("loans") },
  returns: v.object({
    name: v.string(),
    memberSince: v.number(),
    isTrustedLender: v.boolean(),
    recentLoans: v.array(
      v.object({
        toolCategory: v.union(toolCategoryValidator, v.null()),
        startDate: v.string(),
        endDate: v.string(),
        status: loanStatusValidator,
        rating: v.union(v.number(), v.null()),
        comment: v.union(v.string(), v.null()),
      }),
    ),
  }),
  handler: async (ctx, { loanId }) => {
    const lender = await requireUser(ctx);
    const loan = await requireLenderLoan(ctx, lender, loanId);

    const borrower = await ctx.db.get("users", loan.borrowerId);
    if (borrower === null) {
      throw new ConvexError({ code: "NOT_FOUND" satisfies ErrorCode });
    }

    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrowerId", (q) => q.eq("borrowerId", borrower._id))
      .order("desc")
      .take(BORROWER_HISTORY_LIMIT);

    const recentLoans = await Promise.all(
      loans.map(async (loan) => {
        const tool = await ctx.db.get("tools", loan.toolId);
        return {
          toolCategory: tool?.category ?? null,
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
          rating: loan.returnRating ?? null,
          comment: loan.returnComment ?? null,
        };
      }),
    );

    return {
      name: borrower.name,
      memberSince: borrower._creationTime,
      isTrustedLender: borrower.isTrustedLender,
      recentLoans,
    };
  },
});

export const approveLoan = mutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const lender = await requireUser(ctx);
    const loan = await requireLenderLoan(ctx, lender, loanId);
    assertLoanTransition(loan.status, "approved");

    const tool = await ctx.db.get("tools", loan.toolId);
    if (tool === null || !tool.isActive) {
      throw new ConvexError({ code: "NOT_FOUND" satisfies ErrorCode });
    }
    // Checked again here, not only at request time: several pending requests
    // may cover the same days and another one may have been approved since.
    if (await hasApprovedLoanOverlapping(ctx, loan.toolId, loan)) {
      throw new ConvexError({ code: "DATE_CONFLICT" satisfies ErrorCode });
    }

    await ctx.db.patch("loans", loanId, { status: "approved", approvedAt: Date.now() });
    await notifyLoanStatusChange(ctx, loan, "approved");
    return null;
  },
});

export const declineLoan = mutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const lender = await requireUser(ctx);
    const loan = await requireLenderLoan(ctx, lender, loanId);
    assertLoanTransition(loan.status, "declined");

    await ctx.db.patch("loans", loanId, { status: "declined" });
    await notifyLoanStatusChange(ctx, loan, "declined");
    return null;
  },
});

// The lender confirms the return because they are the one getting the tool
// back, and rates it in the same step so the feedback can never be detached
// from (or added to) a loan that was not returned.
export const markLoanReturned = mutation({
  args: { loanId: v.id("loans"), rating: v.number(), comment: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { loanId, rating, comment }) => {
    const lender = await requireUser(ctx);
    const loan = await requireLenderLoan(ctx, lender, loanId);
    assertLoanTransition(loan.status, "returned");
    const feedback = normalizeReturnFeedback({ rating, comment });

    await ctx.db.patch("loans", loanId, {
      status: "returned",
      returnedAt: Date.now(),
      returnRating: feedback.rating,
      returnComment: feedback.comment,
    });
    await notifyLoanStatusChange(ctx, loan, "returned");
    return null;
  },
});
