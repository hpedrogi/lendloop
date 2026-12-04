import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  NOTIFICATION_RECIPIENT_BY_STATUS,
  NOTIFICATION_TYPE_BY_STATUS,
  type LoanStatus,
} from "./constants";

type NotifiableLoan = Pick<Doc<"loans">, "_id" | "borrowerId" | "lenderId">;

// Every loan status change goes through here, so the in-app bell and the n8n
// message always agree on who hears about it.
export async function notifyLoanStatusChange(
  ctx: Pick<MutationCtx, "db" | "scheduler">,
  loan: NotifiableLoan,
  status: LoanStatus,
): Promise<void> {
  const recipientId =
    NOTIFICATION_RECIPIENT_BY_STATUS[status] === "lender" ? loan.lenderId : loan.borrowerId;
  // Written in the same transaction as the status change: the bell can never
  // show an update that was rolled back, or miss one that committed.
  await ctx.db.insert("notifications", {
    recipientId,
    loanId: loan._id,
    type: NOTIFICATION_TYPE_BY_STATUS[status],
  });
  // Mutations must stay deterministic, so they never call n8n themselves: the
  // scheduled action runs only if the mutation commits, and its failures can
  // never roll back the loan change the user just made.
  await ctx.scheduler.runAfter(0, internal.automation.sendLoanNotification, {
    loanId: loan._id,
    status,
  });
}
