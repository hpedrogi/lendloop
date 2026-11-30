import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { rangesOverlap, type DateRange } from "./dates";

// Only approved loans block dates: several neighbors may ask for the same
// days and the owner decides which request to approve.
export async function hasApprovedLoanOverlapping(
  ctx: Pick<QueryCtx, "db">,
  toolId: Id<"tools">,
  range: DateRange,
): Promise<boolean> {
  const approvedLoans = ctx.db
    .query("loans")
    .withIndex("by_toolId_and_status", (q) => q.eq("toolId", toolId).eq("status", "approved"));
  // Returned loans leave the "approved" status, so this set stays small;
  // iterating lets us stop at the first conflict.
  for await (const loan of approvedLoans) {
    if (rangesOverlap(loan, range)) {
      return true;
    }
  }
  return false;
}
