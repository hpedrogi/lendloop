import { ConvexError } from "convex/values";
import type { UserIdentity } from "convex/server";
import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import type { ErrorCode } from "./constants";

// The JWT is the only trusted source of who is calling; never read identity
// from function arguments.
export async function requireIdentity(ctx: Pick<QueryCtx, "auth">): Promise<UserIdentity> {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null) {
    throw new ConvexError({ code: "UNAUTHENTICATED" satisfies ErrorCode });
  }
  return identity;
}

// Resolves the caller's profile, which carries the role and is the owner
// reference for tools and loans. A valid JWT without a profile means the
// client has not run users.syncCurrentUser yet.
export async function requireUser(ctx: Pick<QueryCtx, "auth" | "db">): Promise<Doc<"users">> {
  const identity = await requireIdentity(ctx);
  const user = await ctx.db
    .query("users")
    .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
    .unique();
  if (user === null) {
    throw new ConvexError({ code: "NOT_FOUND" satisfies ErrorCode });
  }
  return user;
}

// Admin powers are checked here on every call, never inferred from the UI:
// the role lives only in Convex and is granted from the CLI.
export async function requireAdmin(ctx: Pick<QueryCtx, "auth" | "db">): Promise<Doc<"users">> {
  const user = await requireUser(ctx);
  if (user.role !== "admin") {
    throw new ConvexError({ code: "FORBIDDEN" satisfies ErrorCode });
  }
  return user;
}
