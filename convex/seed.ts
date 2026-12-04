import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { DAY_MS, type LoanStatus, type ToolCategory, type ToolCondition } from "./lib/constants";
import { toIsoDate } from "./lib/dates";

// Demo data for local development, run from the CLI only:
//   npx convex run seed:seedDemoData
//   npx convex run seed:clearDemoData
// Seed users carry a `seed_` clerkId that Clerk never issues (`user_...`), so
// they cannot sign in and are easy to find and remove again.
const SEED_USERS = [
  {
    key: "maria",
    clerkId: "seed_maria",
    name: "Maria Silva",
    email: "maria@example.test",
    isTrustedLender: true,
  },
  {
    key: "joao",
    clerkId: "seed_joao",
    name: "João Souza",
    email: "joao@example.test",
    isTrustedLender: false,
  },
] as const;

type SeedUserKey = (typeof SEED_USERS)[number]["key"];

type SeedTool = {
  key: string;
  owner: SeedUserKey;
  name: string;
  category: ToolCategory;
  condition: ToolCondition;
  description: string;
  isActive: boolean;
};

const SEED_TOOLS: SeedTool[] = [
  {
    key: "drill",
    owner: "maria",
    name: "Cordless drill",
    category: "power_tools",
    condition: "good",
    description: "18V drill with two batteries and a basic bit set.",
    isActive: true,
  },
  {
    key: "mower",
    owner: "maria",
    name: "Electric lawn mower",
    category: "garden",
    condition: "fair",
    description: "Works well on small lawns; the extension cord is included.",
    isActive: true,
  },
  {
    key: "tent",
    owner: "maria",
    name: "4-person tent",
    category: "camping",
    condition: "good",
    description: "Waterproof dome tent, sets up in about ten minutes.",
    isActive: true,
  },
  {
    key: "washer",
    owner: "maria",
    name: "Pressure washer",
    category: "cleaning",
    condition: "good",
    description: "Great for patios and bikes. Bring your own hose.",
    isActive: true,
  },
  {
    key: "jigsaw",
    owner: "maria",
    name: "Old jigsaw",
    category: "power_tools",
    condition: "worn",
    description: "Removed listing, kept to show inactive tools are hidden.",
    isActive: false,
  },
  {
    key: "mixer",
    owner: "joao",
    name: "Stand mixer",
    category: "kitchen",
    condition: "new",
    description: "5L bowl with whisk, paddle and dough hook.",
    isActive: true,
  },
  {
    key: "trimmer",
    owner: "joao",
    name: "Hedge trimmer",
    category: "garden",
    condition: "good",
    description: "Cordless, light enough for one-handed use.",
    isActive: true,
  },
  {
    key: "ladder",
    owner: "joao",
    name: "Aluminium ladder",
    category: "hand_tools",
    condition: "good",
    description: "Folding 3-section ladder, reaches about 4 m.",
    isActive: true,
  },
];

// Offsets are in days from today so the data stays meaningful whenever the
// seed runs: one loan per lifecycle status, plus an overdue one for the
// n8n reminder workflow.
type SeedLoan = {
  toolKey: string;
  borrower: SeedUserKey;
  startOffset: number;
  endOffset: number;
  status: LoanStatus;
  returnedOffset?: number;
};

const SEED_LOANS: SeedLoan[] = [
  { toolKey: "drill", borrower: "joao", startOffset: -2, endOffset: 2, status: "approved" },
  { toolKey: "washer", borrower: "joao", startOffset: -10, endOffset: -3, status: "approved" },
  { toolKey: "mower", borrower: "joao", startOffset: 5, endOffset: 7, status: "requested" },
  {
    toolKey: "tent",
    borrower: "joao",
    startOffset: -20,
    endOffset: -15,
    status: "returned",
    returnedOffset: -15,
  },
  { toolKey: "mixer", borrower: "maria", startOffset: 3, endOffset: 4, status: "declined" },
  { toolKey: "trimmer", borrower: "maria", startOffset: 8, endOffset: 9, status: "cancelled" },
];

const seedSummaryValidator = v.object({
  users: v.number(),
  tools: v.number(),
  loans: v.number(),
});

async function findSeedUserIds(ctx: MutationCtx): Promise<Id<"users">[]> {
  const ids: Id<"users">[] = [];
  for (const { clerkId } of SEED_USERS) {
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", clerkId))
      .unique();
    if (user !== null) {
      ids.push(user._id);
    }
  }
  return ids;
}

export const seedDemoData = internalMutation({
  args: {},
  returns: v.union(
    v.object({ created: v.literal(false) }),
    v.object({ created: v.literal(true), ...seedSummaryValidator.fields }),
  ),
  handler: async (ctx) => {
    // Running twice must not duplicate data: clear first to start over.
    if ((await findSeedUserIds(ctx)).length > 0) {
      return { created: false as const };
    }

    const userIds = {} as Record<SeedUserKey, Id<"users">>;
    for (const { key, clerkId, name, email, isTrustedLender } of SEED_USERS) {
      userIds[key] = await ctx.db.insert("users", {
        clerkId,
        name,
        email,
        role: "user",
        isTrustedLender,
      });
    }

    const tools: Record<string, { toolId: Id<"tools">; ownerId: Id<"users"> }> = {};
    for (const { key, owner, ...tool } of SEED_TOOLS) {
      const ownerId = userIds[owner];
      // A mutation cannot store files, so demo tools start without photos and
      // the catalogs show their placeholder.
      const toolId = await ctx.db.insert("tools", { ...tool, ownerId, imageIds: [] });
      tools[key] = { toolId, ownerId };
    }

    const now = Date.now();
    for (const loan of SEED_LOANS) {
      const { toolId, ownerId } = tools[loan.toolKey];
      await ctx.db.insert("loans", {
        toolId,
        borrowerId: userIds[loan.borrower],
        lenderId: ownerId,
        startDate: toIsoDate(now + loan.startOffset * DAY_MS),
        endDate: toIsoDate(now + loan.endOffset * DAY_MS),
        status: loan.status,
        // Approved the day before it starts, like a lender answering in time.
        ...((loan.status === "approved" || loan.status === "returned") && {
          approvedAt: now + (loan.startOffset - 1) * DAY_MS,
        }),
        ...(loan.returnedOffset !== undefined && {
          returnedAt: now + loan.returnedOffset * DAY_MS,
        }),
      });
    }

    return {
      created: true as const,
      users: SEED_USERS.length,
      tools: SEED_TOOLS.length,
      loans: SEED_LOANS.length,
    };
  },
});

// Removes the seed users and everything attached to them, including loans
// a real account made against a seed tool, so no dangling references remain.
export const clearDemoData = internalMutation({
  args: {},
  returns: seedSummaryValidator,
  handler: async (ctx) => {
    const userIds = await findSeedUserIds(ctx);
    let tools = 0;
    let loans = 0;

    for (const userId of userIds) {
      const lent = ctx.db.query("loans").withIndex("by_lenderId", (q) => q.eq("lenderId", userId));
      const borrowed = ctx.db
        .query("loans")
        .withIndex("by_borrowerId", (q) => q.eq("borrowerId", userId));
      for (const loanQuery of [lent, borrowed]) {
        for await (const loan of loanQuery) {
          const events = ctx.db
            .query("automationEvents")
            .withIndex("by_loanId", (q) => q.eq("loanId", loan._id));
          for await (const event of events) {
            await ctx.db.delete("automationEvents", event._id);
          }
          await ctx.db.delete("loans", loan._id);
          loans += 1;
        }
      }

      const owned = ctx.db
        .query("tools")
        .withIndex("by_ownerId_and_isActive", (q) => q.eq("ownerId", userId));
      for await (const tool of owned) {
        await ctx.db.delete("tools", tool._id);
        tools += 1;
      }

      await ctx.db.delete("users", userId);
    }

    return { users: userIds.length, tools, loans };
  },
});
