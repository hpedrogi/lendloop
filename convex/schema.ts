import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  automationEventStatusValidator,
  automationEventTypeValidator,
  automationFailureReasonValidator,
  loanStatusValidator,
  notificationTypeValidator,
  toolCategoryValidator,
  toolConditionValidator,
  userRoleValidator,
} from "./lib/validators";

export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    name: v.string(),
    email: v.string(),
    role: userRoleValidator,
    isTrustedLender: v.boolean(),
  }).index("by_clerkId", ["clerkId"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: toolCategoryValidator,
    condition: toolConditionValidator,
    description: v.string(),
    // Ordered photo list; the first one is the cover shown in the catalogs.
    imageIds: v.array(v.id("_storage")),
    isActive: v.boolean(),
  })
    .index("by_ownerId_and_isActive", ["ownerId", "isActive"])
    .index("by_isActive", ["isActive"])
    .index("by_isActive_and_category", ["isActive", "category"]),

  loans: defineTable({
    toolId: v.id("tools"),
    borrowerId: v.id("users"),
    lenderId: v.id("users"),
    // ISO dates (YYYY-MM-DD): a loan spans whole days, so no time zone math.
    startDate: v.string(),
    endDate: v.string(),
    status: loanStatusValidator,
    // Unset on loans approved before it was recorded; the UI then omits it.
    approvedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
    // Lender's feedback on the return, shown to future lenders of this borrower.
    returnRating: v.optional(v.number()),
    returnComment: v.optional(v.string()),
  })
    .index("by_toolId_and_status", ["toolId", "status"])
    .index("by_borrowerId", ["borrowerId"])
    .index("by_borrowerId_and_status", ["borrowerId", "status"])
    .index("by_lenderId", ["lenderId"])
    .index("by_lenderId_and_status", ["lenderId", "status"])
    .index("by_status_and_endDate", ["status", "endDate"]),

  automationEvents: defineTable({
    loanId: v.id("loans"),
    type: automationEventTypeValidator,
    status: automationEventStatusValidator,
    // Makes n8n write-backs safe to retry: one record per key.
    idempotencyKey: v.string(),
  })
    .index("by_loanId", ["loanId"])
    .index("by_loanId_and_type", ["loanId", "type"])
    .index("by_idempotencyKey", ["idempotencyKey"]),

  // One row per failed attempt, so the admin can see errors that a later
  // retry recovered from; automationEvents only keeps the final outcome.
  // No payload or error text is stored: just ids, a closed reason and the
  // HTTP status, which keeps PII and secrets out of the log.
  automationFailures: defineTable({
    loanId: v.id("loans"),
    type: automationEventTypeValidator,
    idempotencyKey: v.string(),
    attempt: v.number(),
    reason: automationFailureReasonValidator,
    httpStatus: v.optional(v.number()),
    willRetry: v.boolean(),
  })
    .index("by_idempotencyKey", ["idempotencyKey"])
    .index("by_loanId", ["loanId"]),

  // In-app copy of each status change for the header bell. Kept apart from
  // automationEvents: those track n8n deliveries, these track what the user has seen.
  notifications: defineTable({
    recipientId: v.id("users"),
    loanId: v.id("loans"),
    type: notificationTypeValidator,
    // Unset while unread, so unread rows sit together at the start of the index.
    readAt: v.optional(v.number()),
  })
    .index("by_recipientId", ["recipientId"])
    .index("by_recipientId_and_readAt", ["recipientId", "readAt"])
    .index("by_loanId", ["loanId"]),
});
