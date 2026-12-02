import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  automationEventStatusValidator,
  automationEventTypeValidator,
  loanStatusValidator,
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
    returnedAt: v.optional(v.number()),
    // Lender's feedback on the return, shown to future lenders of this borrower.
    returnRating: v.optional(v.number()),
    returnComment: v.optional(v.string()),
  })
    .index("by_toolId_and_status", ["toolId", "status"])
    .index("by_borrowerId", ["borrowerId"])
    .index("by_lenderId", ["lenderId"])
    .index("by_status_and_endDate", ["status", "endDate"]),

  automationEvents: defineTable({
    loanId: v.id("loans"),
    type: automationEventTypeValidator,
    status: automationEventStatusValidator,
    // Makes n8n write-backs safe to retry: one record per key.
    idempotencyKey: v.string(),
  })
    .index("by_loanId", ["loanId"])
    .index("by_idempotencyKey", ["idempotencyKey"]),
});
