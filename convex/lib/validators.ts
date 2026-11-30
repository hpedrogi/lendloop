import { v, type VLiteral } from "convex/values";
import {
  AUTOMATION_EVENT_STATUSES,
  AUTOMATION_EVENT_TYPES,
  LOAN_STATUSES,
  TOOL_CATEGORIES,
  TOOL_CONDITIONS,
  USER_ROLES,
} from "./constants";

type LiteralValidators<T extends readonly string[]> = { [K in keyof T]: VLiteral<T[K]> };

// Builds `v.union(v.literal(a), v.literal(b), ...)` from a constant tuple, so
// the schema can never drift from the values the frontend shows.
function literalUnion<const T extends readonly [string, string, ...string[]]>(values: T) {
  // Array#map widens tuples to arrays; the cast restores the per-item literal types.
  const literals = values.map((value) => v.literal(value)) as unknown as LiteralValidators<T>;
  return v.union(...literals);
}

export const toolCategoryValidator = literalUnion(TOOL_CATEGORIES);
export const toolConditionValidator = literalUnion(TOOL_CONDITIONS);
export const loanStatusValidator = literalUnion(LOAN_STATUSES);
export const userRoleValidator = literalUnion(USER_ROLES);
export const automationEventTypeValidator = literalUnion(AUTOMATION_EVENT_TYPES);
export const automationEventStatusValidator = literalUnion(AUTOMATION_EVENT_STATUSES);
