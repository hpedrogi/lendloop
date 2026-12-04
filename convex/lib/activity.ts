import { v, type Infer } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { LOAN_ACTIVITY_LIMIT, LOAN_STATUSES, type LoanStatus } from "./constants";
import { parseIdempotencyKey } from "./idempotency";
import {
  automationEventStatusValidator,
  automationEventTypeValidator,
  loanStatusValidator,
} from "./validators";

// What the loan lists show about automation: what happened and when, never
// the payload or the recipient's contact. Anyone who may see the loan may see
// this, so it adds no new exposure.
export const loanActivityValidator = v.object({
  type: automationEventTypeValidator,
  status: automationEventStatusValidator,
  // Which status change a notification was about; null for reminders.
  notifiedStatus: v.union(loanStatusValidator, v.null()),
  at: v.number(),
});

export type LoanActivity = Infer<typeof loanActivityValidator>;

function isLoanStatus(value: string): value is LoanStatus {
  return (LOAN_STATUSES as readonly string[]).includes(value);
}

// The notified status is already in the idempotency key
// (`request_notification:<loanId>:<status>`), so no extra column is stored.
export function parseNotifiedStatus(idempotencyKey: string): LoanStatus | null {
  const key = parseIdempotencyKey(idempotencyKey);
  if (key === null || key.type !== "request_notification" || !isLoanStatus(key.scope)) {
    return null;
  }
  return key.scope;
}

export async function loadLoanActivity(
  ctx: Pick<QueryCtx, "db">,
  loanId: Id<"loans">,
): Promise<LoanActivity[]> {
  const events = await ctx.db
    .query("automationEvents")
    .withIndex("by_loanId", (q) => q.eq("loanId", loanId))
    .order("desc")
    .take(LOAN_ACTIVITY_LIMIT);
  return events.map((event) => ({
    type: event.type,
    status: event.status,
    notifiedStatus: parseNotifiedStatus(event.idempotencyKey),
    at: event._creationTime,
  }));
}
