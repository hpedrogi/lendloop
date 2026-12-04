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
import { deleteDroppedImages, getCoverUrl, validateToolImages } from "./lib/images";
import { deactivateTool, normalizeToolText } from "./lib/listings";
import { toolCategoryValidator, toolConditionValidator } from "./lib/validators";

// Public by design: the explicit projection guarantees signed-out visitors
// never receive owner ids, descriptions or any other field. The cover photo
// is listing content, not owner data, and goes out as a URL only: storage ids
// stay with the owner.
export const listPublic = query({
  args: {},
  returns: v.array(
    v.object({
      name: v.string(),
      category: toolCategoryValidator,
      imageUrl: v.union(v.string(), v.null()),
    }),
  ),
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_isActive", (q) => q.eq("isActive", true))
      .order("desc")
      .take(PUBLIC_TOOLS_LIMIT);

    return Promise.all(
      tools.map(async (tool) => ({
        name: tool.name,
        category: tool.category,
        imageUrl: await getCoverUrl(ctx, tool),
      })),
    );
  },
});

// Signed-in catalog. The date range comes from the client because a query
// cannot read the clock; it only drives the availability flag, never access.
// Owner identity stays out of the projection: borrowers see whose tool it is
// only once a loan exists. The caller's own listings are left out because they
// cannot be borrowed and already live under "My listings". The Trusted Lender flag is the one exception, as it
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
      imageUrl: v.union(v.string(), v.null()),
      isAvailable: v.boolean(),
      isOwnerTrusted: v.boolean(),
    }),
  ),
  handler: async (ctx, { from, to }) => {
    const user = await requireUser(ctx);
    if (!isValidDateRange(from, to)) {
      throw new ConvexError({ code: "INVALID_INPUT" satisfies ErrorCode });
    }

    // Skipping own tools while streaming (instead of filtering after take)
    // keeps the limit filled with tools the caller can actually borrow.
    const tools: Doc<"tools">[] = [];
    for await (const tool of ctx.db
      .query("tools")
      .withIndex("by_isActive", (q) => q.eq("isActive", true))
      .order("desc")) {
      if (tool.ownerId === user._id) continue;
      tools.push(tool);
      if (tools.length === CATALOG_TOOLS_LIMIT) break;
    }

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
        imageUrl: await getCoverUrl(ctx, tool),
        isAvailable: !(await hasApprovedLoanOverlapping(ctx, tool._id, {
          startDate: from,
          endDate: to,
        })),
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

// The owner gets every photo with its storage id, which the edit form sends
// back to keep, reorder or drop photos.
export const listMyListings = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("tools"),
      ...toolFields,
      images: v.array(
        v.object({ storageId: v.id("_storage"), url: v.union(v.string(), v.null()) }),
      ),
      isOwnerTrusted: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    const owner = await requireUser(ctx);

    const tools = await ctx.db
      .query("tools")
      .withIndex("by_ownerId_and_isActive", (q) => q.eq("ownerId", owner._id).eq("isActive", true))
      .order("desc")
      .take(MY_LISTINGS_LIMIT);

    return Promise.all(
      tools.map(async ({ _id, name, category, condition, description, imageIds }) => ({
        _id,
        name,
        category,
        condition,
        description,
        images: await Promise.all(
          imageIds.map(async (storageId) => ({
            storageId,
            url: await ctx.storage.getUrl(storageId),
          })),
        ),
        isOwnerTrusted: owner.isTrustedLender,
      })),
    );
  },
});

// Photos go straight from the browser to Convex storage; the listing then
// references them by id. Any member may upload, since a new listing has no
// tool to check ownership against yet.
export const generateImageUploadUrl = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    await requireUser(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

const imageIdsField = { imageIds: v.array(v.id("_storage")) };

// The owner is always the caller: an ownerId argument would let anyone list
// tools in someone else's name.
export const createTool = mutation({
  args: { ...toolFields, ...imageIdsField },
  returns: v.id("tools"),
  handler: async (ctx, { category, condition, imageIds, ...text }) => {
    const owner = await requireUser(ctx);
    const { name, description } = normalizeToolText(text);
    await validateToolImages(ctx, imageIds);

    return await ctx.db.insert("tools", {
      ownerId: owner._id,
      name,
      category,
      condition,
      description,
      imageIds,
      isActive: true,
    });
  },
});

export const updateTool = mutation({
  args: { toolId: v.id("tools"), ...toolFields, ...imageIdsField },
  returns: v.null(),
  handler: async (ctx, { toolId, category, condition, imageIds, ...text }) => {
    const owner = await requireUser(ctx);
    const tool = await requireOwnActiveTool(ctx, owner, toolId);
    const { name, description } = normalizeToolText(text);
    await validateToolImages(ctx, imageIds);

    await deleteDroppedImages(ctx, tool.imageIds, imageIds);
    await ctx.db.patch("tools", toolId, { name, category, condition, description, imageIds });
    return null;
  },
});

// The owner removes their own listing; see deactivateTool for what happens
// to its loans.
export const removeTool = mutation({
  args: { toolId: v.id("tools") },
  returns: v.null(),
  handler: async (ctx, { toolId }) => {
    const owner = await requireUser(ctx);
    await requireOwnActiveTool(ctx, owner, toolId);

    await deactivateTool(ctx, toolId);
    return null;
  },
});
