/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import { LOAN_STATUSES } from "./lib/constants";
import { addDays, toIsoDate } from "./lib/dates";
import schema from "./schema";
import { createLoan, createTool, createUser } from "./test.factories";

const modules = import.meta.glob("./**/*.ts");

const TODAY = "2026-11-26";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("seed.seedDemoData", () => {
  it("creates the demo users, tools and one loan per lifecycle status", async () => {
    const t = convexTest(schema, modules);

    const result = await t.mutation(internal.seed.seedDemoData, {});

    expect(result).toEqual({ created: true, users: 2, tools: 8, loans: 6 });
    const { users, tools, loans } = await t.run(async (ctx) => ({
      users: await ctx.db.query("users").collect(),
      tools: await ctx.db.query("tools").collect(),
      loans: await ctx.db.query("loans").collect(),
    }));
    expect(users).toHaveLength(2);
    expect(users.every((user) => user.clerkId.startsWith("seed_") && user.role === "user")).toBe(
      true,
    );
    expect(tools).toHaveLength(8);
    expect(tools.filter((tool) => !tool.isActive)).toHaveLength(1);
    expect(new Set(loans.map((loan) => loan.status))).toEqual(new Set(LOAN_STATUSES));
  });

  it("sets returnedAt only on the returned loan", async () => {
    const t = convexTest(schema, modules);

    await t.mutation(internal.seed.seedDemoData, {});

    const loans = await t.run((ctx) => ctx.db.query("loans").collect());
    const withReturnedAt = loans.filter((loan) => loan.returnedAt !== undefined);
    expect(withReturnedAt.map((loan) => loan.status)).toEqual(["returned"]);
  });

  it("links every loan to the tool owner as lender and to a different borrower", async () => {
    const t = convexTest(schema, modules);

    await t.mutation(internal.seed.seedDemoData, {});

    const loansWithOwner = await t.run(async (ctx) => {
      const loans = await ctx.db.query("loans").collect();
      return Promise.all(
        loans.map(async (loan) => ({ loan, tool: await ctx.db.get("tools", loan.toolId) })),
      );
    });
    for (const { loan, tool } of loansWithOwner) {
      expect(loan.lenderId).toBe(tool?.ownerId);
      expect(loan.borrowerId).not.toBe(loan.lenderId);
    }
  });

  it("computes dates from today, with one approved loan already overdue", async () => {
    const t = convexTest(schema, modules);

    await t.mutation(internal.seed.seedDemoData, {});

    const loans = await t.run((ctx) => ctx.db.query("loans").collect());
    const approved = loans.filter((loan) => loan.status === "approved");
    expect(approved.map(({ startDate, endDate }) => ({ startDate, endDate }))).toEqual(
      expect.arrayContaining([
        { startDate: "2026-11-24", endDate: "2026-11-28" },
        { startDate: "2026-11-16", endDate: "2026-11-23" },
      ]),
    );
    expect(approved.filter((loan) => loan.endDate < TODAY)).toHaveLength(1);
  });

  it("dates the approval of every loan that was approved, the day before it starts", async () => {
    const t = convexTest(schema, modules);

    await t.mutation(internal.seed.seedDemoData, {});

    const loans = await t.run((ctx) => ctx.db.query("loans").collect());
    for (const loan of loans) {
      if (loan.status === "approved" || loan.status === "returned") {
        expect(toIsoDate(loan.approvedAt ?? 0)).toBe(addDays(loan.startDate, -1));
      } else {
        expect(loan.approvedAt).toBeUndefined();
      }
    }
  });

  it("does nothing when the demo data already exists", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.seed.seedDemoData, {});

    const result = await t.mutation(internal.seed.seedDemoData, {});

    expect(result).toEqual({ created: false });
    const counts = await t.run(async (ctx) => ({
      users: (await ctx.db.query("users").collect()).length,
      tools: (await ctx.db.query("tools").collect()).length,
      loans: (await ctx.db.query("loans").collect()).length,
    }));
    expect(counts).toEqual({ users: 2, tools: 8, loans: 6 });
  });
});

describe("seed.clearDemoData", () => {
  it("removes demo data, related loans and automation events but keeps real data", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.seed.seedDemoData, {});
    const realUserId = await createUser(t, { clerkId: "user_real" });
    const realToolId = await createTool(t, { ownerId: realUserId });
    const seedTool = await t.run((ctx) =>
      ctx.db
        .query("tools")
        .withIndex("by_isActive", (q) => q.eq("isActive", true))
        .first(),
    );
    if (seedTool === null) {
      throw new Error("Seed should have created active tools");
    }
    const loanOnSeedToolId = await createLoan(t, {
      toolId: seedTool._id,
      borrowerId: realUserId,
      lenderId: seedTool.ownerId,
      status: "requested",
    });
    await t.run((ctx) =>
      ctx.db.insert("automationEvents", {
        loanId: loanOnSeedToolId,
        type: "request_notification",
        status: "sent",
        idempotencyKey: `request_notification:${loanOnSeedToolId}`,
      }),
    );

    const result = await t.mutation(internal.seed.clearDemoData, {});

    expect(result).toEqual({ users: 2, tools: 8, loans: 7 });
    const remaining = await t.run(async (ctx) => ({
      users: await ctx.db.query("users").collect(),
      tools: await ctx.db.query("tools").collect(),
      loans: await ctx.db.query("loans").collect(),
      events: await ctx.db.query("automationEvents").collect(),
    }));
    expect(remaining.users.map((user) => user._id)).toEqual([realUserId]);
    expect(remaining.tools.map((tool) => tool._id)).toEqual([realToolId]);
    expect(remaining.loans).toEqual([]);
    expect(remaining.events).toEqual([]);
  });

  it("returns zero counts when there is no demo data", async () => {
    const t = convexTest(schema, modules);

    const result = await t.mutation(internal.seed.clearDemoData, {});

    expect(result).toEqual({ users: 0, tools: 0, loans: 0 });
  });
});
