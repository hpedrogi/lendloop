import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import {
  ADMIN_LOANS_LIMIT,
  ADMIN_TOOLS_LIMIT,
  ADMIN_USERS_LIMIT,
  MY_LISTINGS_LIMIT,
  type ErrorCode,
} from "./lib/constants";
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

export const listAllLoans = query({
  args: { status: v.optional(loanStatusValidator) },
  returns: v.array(
    v.object({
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
    }),
  ),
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
