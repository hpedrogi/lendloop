import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { requireUser } from "./lib/auth";
import { hasApprovedLoanOverlapping } from "./lib/availability";
import type { ErrorCode } from "./lib/constants";
import { earliestBookableDate, isValidDateRange } from "./lib/dates";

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
