import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { requireIdentity } from "./lib/auth";
import type { ErrorCode } from "./lib/constants";
import { userRoleValidator } from "./lib/validators";

// Creates or refreshes the caller's profile from their Clerk JWT. Role and
// trust are never taken from the client: new users start as plain users and
// existing values are left untouched.
export const syncCurrentUser = mutation({
  args: {},
  returns: v.id("users"),
  handler: async (ctx) => {
    const identity = await requireIdentity(ctx);
    // The email is the notification channel, so a profile without one is useless.
    if (!identity.email) {
      throw new ConvexError({ code: "INVALID_IDENTITY" satisfies ErrorCode });
    }
    const profile = { name: identity.name ?? identity.email, email: identity.email };

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();
    if (existing !== null) {
      await ctx.db.patch(existing._id, profile);
      return existing._id;
    }

    return await ctx.db.insert("users", {
      clerkId: identity.subject,
      ...profile,
      role: "user",
      isTrustedLender: false,
    });
  },
});

// Returns null instead of throwing so the UI can render signed-out and
// not-yet-synced states without error handling.
export const getCurrentUser = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      _id: v.id("users"),
      name: v.string(),
      email: v.string(),
      role: userRoleValidator,
      isTrustedLender: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (identity === null) {
      return null;
    }

    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();
    if (user === null) {
      return null;
    }

    const { _id, name, email, role, isTrustedLender } = user;
    return { _id, name, email, role, isTrustedLender };
  },
});

// Internal on purpose: roles are granted from the CLI
// (`npx convex run users:setRole`), never by a client call.
export const setRole = internalMutation({
  args: { clerkId: v.string(), role: userRoleValidator },
  returns: v.null(),
  handler: async (ctx, { clerkId, role }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", clerkId))
      .unique();
    if (user === null) {
      throw new ConvexError({ code: "NOT_FOUND" satisfies ErrorCode });
    }

    await ctx.db.patch(user._id, { role });
    return null;
  },
});
