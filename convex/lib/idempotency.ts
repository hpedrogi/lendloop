import type { AutomationEventType } from "./constants";

// Idempotency keys name one automation outcome: `<type>:<loanId>:<scope>`,
// where the scope is the loan status for notifications and the calendar day
// for reminders. Ids and both scopes never contain ":", so splitting is safe.
const KEY_SEPARATOR = ":";

export function buildIdempotencyKey(
  type: AutomationEventType,
  loanId: string,
  scope: string,
): string {
  return [type, loanId, scope].join(KEY_SEPARATOR);
}

export function parseIdempotencyKey(
  key: string,
): { type: string; loanId: string; scope: string } | null {
  const parts = key.split(KEY_SEPARATOR);
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
    return null;
  }
  const [type, loanId, scope] = parts;
  return { type, loanId, scope };
}
