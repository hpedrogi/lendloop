import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { requireUser } from "./lib/auth";
import { hasApprovedLoanOverlapping } from "./lib/availability";
import { loadTrustedLenderFlags } from "./lib/trust";
import {
  CATALOG_TOOLS_LIMIT,
  MY_LISTINGS_LIMIT,
  PUBLIC_TOOLS_LIMIT,
  type ErrorCode,
} from "./lib/constants";
import { isValidDateRange } from "./lib/dates";
import { assertLoanTransition } from "./lib/transitions";
import { normalizeToolText } from "./lib/listings";
import { toolCategoryValidator, toolConditionValidator } from "./lib/validators";

// Public by design: the explicit projection guarantees signed-out visitors
// never receive owner ids, descriptions or any other field.
export const listPublic = query({
  args: {},
  returns: v.array(v.object({ name: v.string(), category: toolCategoryValidator })),
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_isActive", (q) => q.eq("isActive", true))
      .order("desc")
      .take(PUBLIC_TOOLS_LIMIT);

    return tools.map(({ name, category }) => ({ name, category }));
  },
});

// Signed-in catalog. The date range comes from the client because a query
// cannot read the clock; it only drives the availability flag, never access.
// Owner identity stays out of the projection: borrowers see whose tool it is
// only once a loan exists. The Trusted Lender flag is the one exception, as it
// is a public reputation badge rather than personal data.
export const listCatalog = query({
  args: { from: v.string(), to: v.string() },
  returns: v.array(
    v.object({
      _id: v.id("tools"),
      name: v.string(),
      category: toolCategoryValidator,
      condition: toolConditionValidator,
      description: v.string(),
      isAvailable: v.boolean(),
      isOwnTool: v.boolean(),
      isOwnerTrusted: v.boolean(),
    }),
  ),
  handler: async (ctx, { from, to }) => {
    const user = await requireUser(ctx);
    if (!isValidDateRange(from, to)) {
      throw new ConvexError({ code: "INVALID_INPUT" satisfies ErrorCode });
    }

    const tools = await ctx.db
      .query("tools")
      .withIndex("by_isActive", (q) => q.eq("isActive", true))
      .order("desc")
      .take(CATALOG_TOOLS_LIMIT);

    const isOwnerTrusted = await loadTrustedLenderFlags(
      ctx,
      tools.map((tool) => tool.ownerId),
    );

    return Promise.all(
      tools.map(async (tool) => ({
        _id: tool._id,
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        description: tool.description,
        isAvailable: !(await hasApprovedLoanOverlapping(ctx, tool._id, {
          startDate: from,
          endDate: to,
        })),
        isOwnTool: tool.ownerId === user._id,
        isOwnerTrusted: isOwnerTrusted.get(tool.ownerId) ?? false,
      })),
    );
  },
});

const toolFields = {
  name: v.string(),
  category: toolCategoryValidator,
  condition: toolConditionValidator,
  description: v.string(),
};

// Resolves a listing the caller may change. Removed listings are reported as
// missing, like everywhere else, so they cannot be edited back into view.
async function requireOwnActiveTool(
  ctx: Pick<QueryCtx, "db">,
  user: Doc<"users">,
  toolId: Id<"tools">,
): Promise<Doc<"tools">> {
  const tool = await ctx.db.get("tools", toolId);
  if (tool === null || !tool.isActive) {
    throw new ConvexError({ code: "NOT_FOUND" satisfies ErrorCode });
  }
  if (tool.ownerId !== user._id) {
    throw new ConvexError({ code: "FORBIDDEN" satisfies ErrorCode });
  }
  return tool;
}

export const listMyListings = query({
  args: {},
  returns: v.array(v.object({ _id: v.id("tools"), ...toolFields, isOwnerTrusted: v.boolean() })),
  handler: async (ctx) => {
    const owner = await requireUser(ctx);

    const tools = await ctx.db
      .query("tools")
      .withIndex("by_ownerId_and_isActive", (q) => q.eq("ownerId", owner._id).eq("isActive", true))
      .order("desc")
      .take(MY_LISTINGS_LIMIT);

    return tools.map(({ _id, name, category, condition, description }) => ({
      _id,
      name,
      category,
      condition,
      description,
      isOwnerTrusted: owner.isTrustedLender,
    }));
  },
});

// The owner is always the caller: an ownerId argument would let anyone list
// tools in someone else's name.
export const createTool = mutation({
  args: toolFields,
  returns: v.id("tools"),
  handler: async (ctx, { category, condition, ...text }) => {
    const owner = await requireUser(ctx);
    const { name, description } = normalizeToolText(text);

    return await ctx.db.insert("tools", {
      ownerId: owner._id,
      name,
      category,
      condition,
      description,
      isActive: true,
    });
  },
});

export const updateTool = mutation({
  args: { toolId: v.id("tools"), ...toolFields },
  returns: v.null(),
  handler: async (ctx, { toolId, category, condition, ...text }) => {
    const owner = await requireUser(ctx);
    await requireOwnActiveTool(ctx, owner, toolId);
    const { name, description } = normalizeToolText(text);

    await ctx.db.patch("tools", toolId, { name, category, condition, description });
    return null;
  },
});

// Soft delete: loans keep pointing at the tool, so history stays readable.
// A tool someone is still holding cannot disappear from under that loan;
// pending requests can never be approved anymore, so they are cancelled.
export const removeTool = mutation({
  args: { toolId: v.id("tools") },
  returns: v.null(),
  handler: async (ctx, { toolId }) => {
    const owner = await requireUser(ctx);
    await requireOwnActiveTool(ctx, owner, toolId);

    const approvedLoan = await ctx.db
      .query("loans")
      .withIndex("by_toolId_and_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
      .first();
    if (approvedLoan !== null) {
      throw new ConvexError({ code: "TOOL_ON_LOAN" satisfies ErrorCode });
    }

    // Read first, then write: patching the status moves each loan out of the
    // index range being iterated.
    const pendingLoans: Doc<"loans">[] = [];
    const pendingQuery = ctx.db
      .query("loans")
      .withIndex("by_toolId_and_status", (q) => q.eq("toolId", toolId).eq("status", "requested"));
    for await (const loan of pendingQuery) {
      pendingLoans.push(loan);
    }
    for (const loan of pendingLoans) {
      assertLoanTransition(loan.status, "cancelled");
      await ctx.db.patch("loans", loan._id, { status: "cancelled" });
    }

    await ctx.db.patch("tools", toolId, { isActive: false });
    return null;
  },
});
