import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { TOOL_DESCRIPTION_MAX_LENGTH, TOOL_NAME_MAX_LENGTH, type ErrorCode } from "./constants";
import { notifyLoanStatusChange } from "./notifications";
import { assertLoanTransition } from "./transitions";

type ToolText = { name: string; description: string };

// Validators only check types; length and blank checks live here so create
// and update apply exactly the same rules.
export function normalizeToolText({ name, description }: ToolText): ToolText {
  const trimmed = { name: name.trim(), description: description.trim() };
  if (
    trimmed.name.length === 0 ||
    trimmed.name.length > TOOL_NAME_MAX_LENGTH ||
    trimmed.description.length === 0 ||
    trimmed.description.length > TOOL_DESCRIPTION_MAX_LENGTH
  ) {
    throw new ConvexError({ code: "INVALID_INPUT" satisfies ErrorCode });
  }
  return trimmed;
}

// Soft delete shared by owners and admins, so moderation follows the same
// rules: loans keep pointing at the tool, so history stays readable. A tool
// someone is still holding cannot disappear from under that loan; pending
// requests can never be approved anymore, so they are cancelled and their
// borrowers notified. Callers check
// who may remove the tool and that it is still active.
export async function deactivateTool(
  ctx: Pick<MutationCtx, "db" | "scheduler">,
  toolId: Id<"tools">,
): Promise<void> {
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
    await notifyLoanStatusChange(ctx, loan, "cancelled");
  }

  await ctx.db.patch("tools", toolId, { isActive: false });
}
