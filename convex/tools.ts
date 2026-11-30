import { ConvexError, v } from "convex/values";
import { query } from "./_generated/server";
import { requireUser } from "./lib/auth";
import { hasApprovedLoanOverlapping } from "./lib/availability";
import { CATALOG_TOOLS_LIMIT, PUBLIC_TOOLS_LIMIT, type ErrorCode } from "./lib/constants";
import { isValidDateRange } from "./lib/dates";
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
// only once a loan exists.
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
      })),
    );
  },
});
