import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireUser } from "./lib/auth";
import { hasApprovedLoanOverlapping } from "./lib/availability";
import { BOOKED_RANGES_LIMIT, type ErrorCode } from "./lib/constants";
import { earliestBookableDate, isIsoDate, isValidDateRange } from "./lib/dates";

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
    return await ctx.db.insert("loans", {
      toolId,
      borrowerId: borrower._id,
      lenderId: tool.ownerId,
      startDate,
      endDate,
      status: "requested",
    });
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
