/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import type { FunctionArgs } from "convex/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  ADMIN_DASHBOARD_LOANS_LIMIT,
  ADMIN_LOANS_LIMIT,
  ADMIN_TOOLS_LIMIT,
  ADMIN_TOTALS_LIMIT,
  ADMIN_USERS_LIMIT,
  AUTOMATION_FAILURE_LOG_LIMIT,
  LOAN_AUTOMATION_LIMIT,
} from "./lib/constants";
import schema from "./schema";
import {
  createAutomationEvent,
  createLoan,
  createTool,
  createUser,
  storeImage,
} from "./test.factories";

const modules = import.meta.glob("./**/*.ts");

const ADMIN = { subject: "user_admin" };
const MEMBER = { subject: "user_member" };

type TestBackend = ReturnType<typeof convexTest>;

async function seedAdminAndMember(t: TestBackend) {
  const adminId = await createUser(t, { clerkId: ADMIN.subject, name: "Ada Admin", role: "admin" });
  const memberId = await createUser(t, { clerkId: MEMBER.subject, name: "Mia Member" });
  return { adminId, memberId };
}

async function getTool(t: TestBackend, toolId: Id<"tools">) {
  return t.run((ctx) => ctx.db.get("tools", toolId));
}

async function getUser(t: TestBackend, userId: Id<"users">) {
  return t.run((ctx) => ctx.db.get("users", userId));
}

describe("admin.listAllTools", () => {
  it("returns every active listing with its owner, newest first", async () => {
    const t = convexTest(schema, modules);
    const { memberId } = await seedAdminAndMember(t);
    await t.run((ctx) => ctx.db.patch("users", memberId, { isTrustedLender: true }));
    await createTool(t, { ownerId: memberId, name: "Removed rake", isActive: false });
    const drillId = await createTool(t, {
      ownerId: memberId,
      name: "Cordless drill",
      category: "power_tools",
      condition: "good",
    });

    const tools = await t.withIdentity(ADMIN).query(api.admin.listAllTools, {});

    expect(tools).toEqual([
      {
        _id: drillId,
        name: "Cordless drill",
        category: "power_tools",
        condition: "good",
        description: expect.any(String),
        imageUrls: [],
        ownerName: "Mia Member",
        isOwnerTrusted: true,
      },
    ]);
  });

  it("returns the photo URLs in order, never the storage ids", async () => {
    const t = convexTest(schema, modules);
    const { memberId } = await seedAdminAndMember(t);
    const cover = await storeImage(t, { content: "cover" });
    const second = await storeImage(t, { content: "second" });
    await createTool(t, { ownerId: memberId, imageIds: [cover, second] });

    const [tool] = await t.withIdentity(ADMIN).query(api.admin.listAllTools, {});

    expect(tool.imageUrls).toEqual([
      await t.run((ctx) => ctx.storage.getUrl(cover)),
      await t.run((ctx) => ctx.storage.getUrl(second)),
    ]);
    expect(tool).not.toHaveProperty("imageIds");
  });

  it("reports a deleted owner as null instead of failing", async () => {
    const t = convexTest(schema, modules);
    const { memberId } = await seedAdminAndMember(t);
    await createTool(t, { ownerId: memberId });
    await t.run((ctx) => ctx.db.delete("users", memberId));

    const [tool] = await t.withIdentity(ADMIN).query(api.admin.listAllTools, {});

    expect(tool).toMatchObject({ ownerName: null, isOwnerTrusted: false });
  });

  it(`returns at most ${ADMIN_TOOLS_LIMIT} listings`, async () => {
    const t = convexTest(schema, modules);
    const { memberId } = await seedAdminAndMember(t);
    for (let index = 0; index <= ADMIN_TOOLS_LIMIT; index++) {
      await createTool(t, { ownerId: memberId, name: `Tool ${index}` });
    }

    const tools = await t.withIdentity(ADMIN).query(api.admin.listAllTools, {});

    expect(tools).toHaveLength(ADMIN_TOOLS_LIMIT);
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);

    await expect(t.query(api.admin.listAllTools, {})).rejects.toThrow(/UNAUTHENTICATED/);
  });

  it("rejects a caller who is not an admin", async () => {
    const t = convexTest(schema, modules);
    await seedAdminAndMember(t);

    await expect(t.withIdentity(MEMBER).query(api.admin.listAllTools, {})).rejects.toThrow(
      /FORBIDDEN/,
    );
  });
});

describe("admin.removeAnyTool", () => {
  it("removes someone else's listing and cancels its pending requests", async () => {
    const t = convexTest(schema, modules);
    const { adminId, memberId } = await seedAdminAndMember(t);
    const toolId = await createTool(t, { ownerId: memberId });
    const pendingId = await createLoan(t, {
      toolId,
      borrowerId: adminId,
      lenderId: memberId,
      status: "requested",
    });

    await t.withIdentity(ADMIN).mutation(api.admin.removeAnyTool, { toolId });

    expect((await getTool(t, toolId))?.isActive).toBe(false);
    const pending = await t.run((ctx) => ctx.db.get("loans", pendingId));
    expect(pending?.status).toBe("cancelled");
  });

  it("rejects a tool that is out on an approved loan", async () => {
    const t = convexTest(schema, modules);
    const { adminId, memberId } = await seedAdminAndMember(t);
    const toolId = await createTool(t, { ownerId: memberId });
    await createLoan(t, { toolId, borrowerId: adminId, lenderId: memberId, status: "approved" });

    await expect(
      t.withIdentity(ADMIN).mutation(api.admin.removeAnyTool, { toolId }),
    ).rejects.toThrow(/TOOL_ON_LOAN/);
    expect((await getTool(t, toolId))?.isActive).toBe(true);
  });

  it("reports an already removed listing as not found", async () => {
    const t = convexTest(schema, modules);
    const { memberId } = await seedAdminAndMember(t);
    const toolId = await createTool(t, { ownerId: memberId, isActive: false });

    await expect(
      t.withIdentity(ADMIN).mutation(api.admin.removeAnyTool, { toolId }),
    ).rejects.toThrow(/NOT_FOUND/);
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);
    const { memberId } = await seedAdminAndMember(t);
    const toolId = await createTool(t, { ownerId: memberId });

    await expect(t.mutation(api.admin.removeAnyTool, { toolId })).rejects.toThrow(
      /UNAUTHENTICATED/,
    );
  });

  it("rejects a caller who is not an admin, even on their own tool", async () => {
    const t = convexTest(schema, modules);
    const { memberId } = await seedAdminAndMember(t);
    const toolId = await createTool(t, { ownerId: memberId });

    await expect(
      t.withIdentity(MEMBER).mutation(api.admin.removeAnyTool, { toolId }),
    ).rejects.toThrow(/FORBIDDEN/);
    expect((await getTool(t, toolId))?.isActive).toBe(true);
  });
});

describe("admin.listAllLoans", () => {
  async function seedLoans(t: TestBackend) {
    const { adminId, memberId } = await seedAdminAndMember(t);
    const toolId = await createTool(t, { ownerId: memberId, name: "Tent", category: "camping" });
    const requestedId = await createLoan(t, {
      toolId,
      borrowerId: adminId,
      lenderId: memberId,
      status: "requested",
      startDate: "2026-12-20",
      endDate: "2026-12-21",
    });
    const approvedId = await createLoan(t, {
      toolId,
      borrowerId: adminId,
      lenderId: memberId,
      status: "approved",
      startDate: "2026-12-10",
      endDate: "2026-12-12",
    });
    return { toolId, requestedId, approvedId };
  }

  it("returns every loan with tool and member names, newest first", async () => {
    const t = convexTest(schema, modules);
    const { requestedId, approvedId } = await seedLoans(t);

    const loans = await t.withIdentity(ADMIN).query(api.admin.listAllLoans, {});

    expect(loans.map((loan) => loan._id)).toEqual([approvedId, requestedId]);
    expect(loans[0]).toEqual({
      _id: approvedId,
      requestedAt: expect.any(Number),
      startDate: "2026-12-10",
      endDate: "2026-12-12",
      status: "approved",
      toolName: "Tent",
      toolCategory: "camping",
      toolImageUrl: null,
      borrowerName: "Ada Admin",
      lenderName: "Mia Member",
      activity: [],
    });
  });

  it("includes each loan's latest automation activity", async () => {
    const t = convexTest(schema, modules);
    const { approvedId } = await seedLoans(t);
    await createAutomationEvent(t, {
      loanId: approvedId,
      type: "overdue_reminder",
      status: "failed",
      idempotencyKey: `overdue_reminder:${approvedId}:2026-12-02`,
    });

    const loans = await t.withIdentity(ADMIN).query(api.admin.listAllLoans, {});

    expect(loans.find((loan) => loan._id === approvedId)?.activity).toEqual([
      { type: "overdue_reminder", status: "failed", notifiedStatus: null, at: expect.any(Number) },
    ]);
  });

  it("filters by status", async () => {
    const t = convexTest(schema, modules);
    const { requestedId } = await seedLoans(t);

    const loans = await t
      .withIdentity(ADMIN)
      .query(api.admin.listAllLoans, { status: "requested" });

    expect(loans.map((loan) => loan._id)).toEqual([requestedId]);
  });

  it("keeps loans whose tool or members were deleted", async () => {
    const t = convexTest(schema, modules);
    const { toolId } = await seedLoans(t);
    await t.run((ctx) => ctx.db.delete("tools", toolId));

    const loans = await t.withIdentity(ADMIN).query(api.admin.listAllLoans, {});

    expect(loans[0]).toMatchObject({ toolName: null, toolCategory: null });
  });

  it(`returns at most ${ADMIN_LOANS_LIMIT} loans`, async () => {
    const t = convexTest(schema, modules);
    const { adminId, memberId } = await seedAdminAndMember(t);
    const toolId = await createTool(t, { ownerId: memberId });
    for (let index = 0; index <= ADMIN_LOANS_LIMIT; index++) {
      await createLoan(t, { toolId, borrowerId: adminId, lenderId: memberId });
    }

    const loans = await t.withIdentity(ADMIN).query(api.admin.listAllLoans, {});

    expect(loans).toHaveLength(ADMIN_LOANS_LIMIT);
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);

    await expect(t.query(api.admin.listAllLoans, {})).rejects.toThrow(/UNAUTHENTICATED/);
  });

  it("rejects a caller who is not an admin", async () => {
    const t = convexTest(schema, modules);
    await seedAdminAndMember(t);

    await expect(t.withIdentity(MEMBER).query(api.admin.listAllLoans, {})).rejects.toThrow(
      /FORBIDDEN/,
    );
  });
});

describe("admin.listUsers", () => {
  it("returns members with role, trust and active listing count, newest first", async () => {
    const t = convexTest(schema, modules);
    const { adminId, memberId } = await seedAdminAndMember(t);
    await createTool(t, { ownerId: memberId });
    await createTool(t, { ownerId: memberId });
    await createTool(t, { ownerId: memberId, isActive: false });

    const users = await t.withIdentity(ADMIN).query(api.admin.listUsers, {});

    expect(users).toEqual([
      {
        _id: memberId,
        name: "Mia Member",
        role: "user",
        isTrustedLender: false,
        activeListings: 2,
        memberSince: expect.any(Number),
      },
      {
        _id: adminId,
        name: "Ada Admin",
        role: "admin",
        isTrustedLender: false,
        activeListings: 0,
        memberSince: expect.any(Number),
      },
    ]);
  });

  it("never exposes email or Clerk id", async () => {
    const t = convexTest(schema, modules);
    await seedAdminAndMember(t);

    const users = await t.withIdentity(ADMIN).query(api.admin.listUsers, {});

    for (const user of users) {
      expect(user).not.toHaveProperty("email");
      expect(user).not.toHaveProperty("clerkId");
    }
  });

  it(`returns at most ${ADMIN_USERS_LIMIT} members`, async () => {
    const t = convexTest(schema, modules);
    await seedAdminAndMember(t);
    for (let index = 0; index < ADMIN_USERS_LIMIT; index++) {
      await createUser(t);
    }

    const users = await t.withIdentity(ADMIN).query(api.admin.listUsers, {});

    expect(users).toHaveLength(ADMIN_USERS_LIMIT);
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);

    await expect(t.query(api.admin.listUsers, {})).rejects.toThrow(/UNAUTHENTICATED/);
  });

  it("rejects a caller who is not an admin", async () => {
    const t = convexTest(schema, modules);
    await seedAdminAndMember(t);

    await expect(t.withIdentity(MEMBER).query(api.admin.listUsers, {})).rejects.toThrow(
      /FORBIDDEN/,
    );
  });
});

describe("admin.setTrustedLender", () => {
  it("marks a member as Trusted Lender and can remove it again", async () => {
    const t = convexTest(schema, modules);
    const { memberId } = await seedAdminAndMember(t);

    await t
      .withIdentity(ADMIN)
      .mutation(api.admin.setTrustedLender, { userId: memberId, isTrusted: true });
    expect((await getUser(t, memberId))?.isTrustedLender).toBe(true);

    await t
      .withIdentity(ADMIN)
      .mutation(api.admin.setTrustedLender, { userId: memberId, isTrusted: false });
    expect((await getUser(t, memberId))?.isTrustedLender).toBe(false);
  });

  it("changes only the trust flag", async () => {
    const t = convexTest(schema, modules);
    const { memberId } = await seedAdminAndMember(t);
    const before = await getUser(t, memberId);

    await t
      .withIdentity(ADMIN)
      .mutation(api.admin.setTrustedLender, { userId: memberId, isTrusted: true });

    expect(await getUser(t, memberId)).toEqual({ ...before, isTrustedLender: true });
  });

  it("reports a missing member as not found", async () => {
    const t = convexTest(schema, modules);
    const { memberId } = await seedAdminAndMember(t);
    await t.run((ctx) => ctx.db.delete("users", memberId));

    await expect(
      t
        .withIdentity(ADMIN)
        .mutation(api.admin.setTrustedLender, { userId: memberId, isTrusted: true }),
    ).rejects.toThrow(/NOT_FOUND/);
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);
    const { memberId } = await seedAdminAndMember(t);

    await expect(
      t.mutation(api.admin.setTrustedLender, { userId: memberId, isTrusted: true }),
    ).rejects.toThrow(/UNAUTHENTICATED/);
  });

  it("rejects a caller who is not an admin, even for themselves", async () => {
    const t = convexTest(schema, modules);
    const { memberId } = await seedAdminAndMember(t);

    await expect(
      t
        .withIdentity(MEMBER)
        .mutation(api.admin.setTrustedLender, { userId: memberId, isTrusted: true }),
    ).rejects.toThrow(/FORBIDDEN/);
    expect((await getUser(t, memberId))?.isTrustedLender).toBe(false);
  });
});

describe("admin.getDashboard", () => {
  const TODAY = "2026-12-02";
  const UTC = { today: TODAY, timezoneOffsetMinutes: 0 };

  afterEach(() => {
    vi.useRealTimers();
  });

  // convex-test keeps creation times increasing, so the clock is pinned before
  // anything is inserted; otherwise later "older" loans inherit the real time.
  async function seedTool(t: TestBackend) {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-01T00:00:00Z"));
    const { adminId, memberId } = await seedAdminAndMember(t);
    const toolId = await createTool(t, { ownerId: memberId, category: "camping" });
    return { toolId, borrowerId: adminId, lenderId: memberId };
  }

  // The dashboard buckets loans by when they were requested, which convex-test
  // takes from the clock at insert time.
  async function createLoanRequestedAt(
    t: TestBackend,
    requestedAt: string,
    loan: Parameters<typeof createLoan>[1],
  ) {
    vi.setSystemTime(new Date(requestedAt));
    return createLoan(t, loan);
  }

  it("summarizes the window and counts pending, active and overdue loans", async () => {
    const t = convexTest(schema, modules);
    const parties = await seedTool(t);
    await createLoanRequestedAt(t, "2026-11-20T10:00:00Z", {
      ...parties,
      status: "approved",
      startDate: "2026-11-25",
      endDate: "2026-11-28",
    });
    await createLoanRequestedAt(t, "2026-11-21T10:00:00Z", { ...parties, status: "declined" });
    await createLoanRequestedAt(t, "2026-12-01T10:00:00Z", {
      ...parties,
      status: "approved",
      startDate: "2026-11-30",
      endDate: "2026-12-04",
    });
    await createLoanRequestedAt(t, "2026-12-01T11:00:00Z", {
      ...parties,
      status: "returned",
      startDate: "2026-11-30",
      endDate: "2026-11-30",
      returnRating: 4,
    });
    await createLoanRequestedAt(t, "2026-12-02T09:00:00Z", { ...parties, status: "requested" });

    const dashboard = await t.withIdentity(ADMIN).query(api.admin.getDashboard, UTC);

    expect(dashboard).toMatchObject({
      windowStart: "2026-11-03",
      requestCount: 5,
      averageLoanDays: 10 / 3,
      approvalRate: 0.75,
      averageReturnRating: 4,
      loansByCategory: [{ category: "camping", count: 5 }],
      pendingCount: 1,
      activeCount: 1,
      overdueCount: 1,
      isTruncated: false,
    });
    expect(dashboard.requestsPerDay.slice(-2)).toEqual([
      { date: "2026-12-01", count: 2 },
      { date: TODAY, count: 1 },
    ]);
  });

  it("counts every member, active listing and loan, however old", async () => {
    const t = convexTest(schema, modules);
    const parties = await seedTool(t);
    await createTool(t, { ownerId: parties.lenderId, isActive: false });
    await createLoanRequestedAt(t, "2026-01-01T10:00:00Z", { ...parties, status: "returned" });
    await createLoanRequestedAt(t, "2026-12-01T10:00:00Z", { ...parties, status: "requested" });

    const { totals } = await t.withIdentity(ADMIN).query(api.admin.getDashboard, UTC);

    expect(totals).toEqual({
      members: { count: 2, isCapped: false },
      listings: { count: 1, isCapped: false },
      loans: { count: 2, isCapped: false },
    });
  });

  it(`caps each total at ${ADMIN_TOTALS_LIMIT} and says so`, async () => {
    const t = convexTest(schema, modules);
    await seedTool(t);
    await t.run(async (ctx) => {
      for (let index = 0; index < ADMIN_TOTALS_LIMIT; index++) {
        await ctx.db.insert("users", {
          clerkId: `user_${index}`,
          name: `Member ${index}`,
          email: `member${index}@example.test`,
          role: "user",
          isTrustedLender: false,
        });
      }
    });

    const { totals } = await t.withIdentity(ADMIN).query(api.admin.getDashboard, UTC);

    expect(totals.members).toEqual({ count: ADMIN_TOTALS_LIMIT, isCapped: true });
  });

  it("leaves older requests out of the window but still counts them as overdue", async () => {
    const t = convexTest(schema, modules);
    const parties = await seedTool(t);
    await createLoanRequestedAt(t, "2026-10-01T10:00:00Z", {
      ...parties,
      status: "approved",
      startDate: "2026-10-05",
      endDate: "2026-10-06",
    });

    const dashboard = await t.withIdentity(ADMIN).query(api.admin.getDashboard, UTC);

    expect(dashboard.requestCount).toBe(0);
    expect(dashboard.overdueCount).toBe(1);
  });

  it("buckets requests by the admin's local day", async () => {
    const t = convexTest(schema, modules);
    const parties = await seedTool(t);
    // 01:00 UTC on Dec 3 is still 22:00 on Dec 2 in UTC-3.
    await createLoanRequestedAt(t, "2026-12-03T01:00:00Z", parties);

    const dashboard = await t
      .withIdentity(ADMIN)
      .query(api.admin.getDashboard, { today: TODAY, timezoneOffsetMinutes: 180 });

    expect(dashboard.requestsPerDay.at(-1)).toEqual({ date: TODAY, count: 1 });
  });

  it(`flags the summary as truncated past ${ADMIN_DASHBOARD_LOANS_LIMIT} loans`, async () => {
    const t = convexTest(schema, modules);
    const parties = await seedTool(t);
    vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
    for (let index = 0; index <= ADMIN_DASHBOARD_LOANS_LIMIT; index++) {
      await createLoan(t, { ...parties, status: "requested" });
    }

    const dashboard = await t.withIdentity(ADMIN).query(api.admin.getDashboard, UTC);

    expect(dashboard.isTruncated).toBe(true);
    expect(dashboard.requestCount).toBe(ADMIN_DASHBOARD_LOANS_LIMIT);
    expect(dashboard.pendingCount).toBe(ADMIN_DASHBOARD_LOANS_LIMIT);
  });

  it("returns only aggregates, never member or loan identifiers", async () => {
    const t = convexTest(schema, modules);
    const parties = await seedTool(t);
    await createLoanRequestedAt(t, "2026-12-01T10:00:00Z", parties);

    const dashboard = await t.withIdentity(ADMIN).query(api.admin.getDashboard, UTC);

    expect(Object.keys(dashboard).sort()).toEqual([
      "activeCount",
      "approvalRate",
      "averageLoanDays",
      "averageReturnRating",
      "isTruncated",
      "loansByCategory",
      "loansByStatus",
      "overdueCount",
      "pendingCount",
      "requestCount",
      "requestsPerDay",
      "totals",
      "windowStart",
    ]);
    expect(JSON.stringify(dashboard)).not.toContain(parties.borrowerId);
  });

  it("rejects unauthenticated callers", async () => {
    const t = convexTest(schema, modules);

    await expect(t.query(api.admin.getDashboard, UTC)).rejects.toThrow(/UNAUTHENTICATED/);
  });

  it("rejects members who are not admins", async () => {
    const t = convexTest(schema, modules);
    await seedAdminAndMember(t);

    await expect(t.withIdentity(MEMBER).query(api.admin.getDashboard, UTC)).rejects.toThrow(
      /FORBIDDEN/,
    );
  });

  it.each([
    { today: "2026-13-40", timezoneOffsetMinutes: 0 },
    { today: TODAY, timezoneOffsetMinutes: 900 },
    { today: TODAY, timezoneOffsetMinutes: 1.5 },
  ])("rejects invalid input %o", async (args) => {
    const t = convexTest(schema, modules);
    await seedAdminAndMember(t);

    await expect(t.withIdentity(ADMIN).query(api.admin.getDashboard, args)).rejects.toThrow(
      /INVALID_INPUT/,
    );
  });
});

describe("admin.listDashboardLoans", () => {
  const TODAY = "2026-12-02";
  const UTC = { today: TODAY, timezoneOffsetMinutes: 0 };

  afterEach(() => {
    vi.useRealTimers();
  });

  // Pinned before any insert so creation times stay where each test puts them.
  async function seedTool(t: TestBackend) {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-01T00:00:00Z"));
    const { adminId, memberId } = await seedAdminAndMember(t);
    const toolId = await createTool(t, { ownerId: memberId, name: "Tent", category: "camping" });
    return { toolId, borrowerId: adminId, lenderId: memberId };
  }

  async function seedRightNow(t: TestBackend) {
    const parties = await seedTool(t);
    const pendingId = await createLoan(t, { ...parties, status: "requested" });
    const activeId = await createLoan(t, {
      ...parties,
      status: "approved",
      startDate: "2026-11-30",
      endDate: "2026-12-04",
    });
    const upcomingId = await createLoan(t, {
      ...parties,
      status: "approved",
      startDate: "2026-12-10",
      endDate: "2026-12-12",
    });
    const overdueId = await createLoan(t, {
      ...parties,
      status: "approved",
      startDate: "2026-11-20",
      endDate: "2026-11-25",
    });
    await createLoan(t, { ...parties, status: "returned" });
    return { parties, pendingId, activeId, upcomingId, overdueId };
  }

  it("lists pending requests with tool and member names", async () => {
    const t = convexTest(schema, modules);
    const { pendingId } = await seedRightNow(t);

    const result = await t
      .withIdentity(ADMIN)
      .query(api.admin.listDashboardLoans, { ...UTC, detail: { kind: "pending" } });

    expect(result).toEqual({
      loans: [
        {
          _id: pendingId,
          requestedAt: expect.any(Number),
          startDate: "2026-12-10",
          endDate: "2026-12-12",
          status: "requested",
          toolName: "Tent",
          toolCategory: "camping",
          toolImageUrl: null,
          borrowerName: "Ada Admin",
          lenderName: "Mia Member",
          activity: [],
        },
      ],
      isTruncated: false,
    });
  });

  it("lists active loans, leaving out the ones that have not started", async () => {
    const t = convexTest(schema, modules);
    const { activeId } = await seedRightNow(t);

    const result = await t
      .withIdentity(ADMIN)
      .query(api.admin.listDashboardLoans, { ...UTC, detail: { kind: "active" } });

    expect(result.loans.map((loan) => loan._id)).toEqual([activeId]);
  });

  it("lists overdue loans", async () => {
    const t = convexTest(schema, modules);
    const { overdueId } = await seedRightNow(t);

    const result = await t
      .withIdentity(ADMIN)
      .query(api.admin.listDashboardLoans, { ...UTC, detail: { kind: "overdue" } });

    expect(result.loans.map((loan) => loan._id)).toEqual([overdueId]);
  });

  it("lists the requests made on a day in the admin's time zone, newest first", async () => {
    const t = convexTest(schema, modules);
    const parties = await seedTool(t);
    vi.setSystemTime(new Date("2026-12-01T02:00:00Z")); // Nov 30, 23:00 in UTC-3
    await createLoan(t, parties);
    vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
    const morningId = await createLoan(t, parties);
    vi.setSystemTime(new Date("2026-12-02T01:00:00Z")); // Dec 1, 22:00 in UTC-3
    const eveningId = await createLoan(t, parties);
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
    await createLoan(t, parties);

    const result = await t.withIdentity(ADMIN).query(api.admin.listDashboardLoans, {
      today: TODAY,
      timezoneOffsetMinutes: 180,
      detail: { kind: "requested_on", date: "2026-12-01" },
    });

    expect(result.loans.map((loan) => loan._id)).toEqual([eveningId, morningId]);
  });

  it("keeps loans whose tool or members were deleted", async () => {
    const t = convexTest(schema, modules);
    const { parties } = await seedRightNow(t);
    await t.run(async (ctx) => {
      await ctx.db.delete("tools", parties.toolId);
      await ctx.db.delete("users", parties.lenderId);
    });

    const result = await t
      .withIdentity(ADMIN)
      .query(api.admin.listDashboardLoans, { ...UTC, detail: { kind: "pending" } });

    expect(result.loans[0]).toMatchObject({
      toolName: null,
      toolCategory: null,
      lenderName: null,
    });
  });

  it(`returns at most ${ADMIN_LOANS_LIMIT} loans and flags the rest`, async () => {
    const t = convexTest(schema, modules);
    const parties = await seedTool(t);
    for (let index = 0; index <= ADMIN_LOANS_LIMIT; index++) {
      await createLoan(t, { ...parties, status: "requested" });
    }

    const result = await t
      .withIdentity(ADMIN)
      .query(api.admin.listDashboardLoans, { ...UTC, detail: { kind: "pending" } });

    expect(result.loans).toHaveLength(ADMIN_LOANS_LIMIT);
    expect(result.isTruncated).toBe(true);
  });

  it.each([
    { today: "2026-13-40", timezoneOffsetMinutes: 0, detail: { kind: "pending" as const } },
    { today: TODAY, timezoneOffsetMinutes: 900, detail: { kind: "pending" as const } },
    {
      today: TODAY,
      timezoneOffsetMinutes: 0,
      detail: { kind: "requested_on" as const, date: "2026-02-30" },
    },
  ])("rejects invalid input %o", async (args) => {
    const t = convexTest(schema, modules);
    await seedAdminAndMember(t);

    await expect(t.withIdentity(ADMIN).query(api.admin.listDashboardLoans, args)).rejects.toThrow(
      /INVALID_INPUT/,
    );
  });

  it("rejects unauthenticated callers", async () => {
    const t = convexTest(schema, modules);

    await expect(
      t.query(api.admin.listDashboardLoans, { ...UTC, detail: { kind: "pending" } }),
    ).rejects.toThrow(/UNAUTHENTICATED/);
  });

  it("rejects members who are not admins", async () => {
    const t = convexTest(schema, modules);
    await seedAdminAndMember(t);

    await expect(
      t
        .withIdentity(MEMBER)
        .query(api.admin.listDashboardLoans, { ...UTC, detail: { kind: "pending" } }),
    ).rejects.toThrow(/FORBIDDEN/);
  });
});

describe("admin.getAutomationHealth", () => {
  const TODAY = "2026-12-02";
  const UTC = { today: TODAY, timezoneOffsetMinutes: 0 };

  afterEach(() => {
    vi.useRealTimers();
  });

  // Creation times drive the window, so each row is inserted at a pinned time.
  function at(time: string) {
    vi.setSystemTime(new Date(time));
  }

  async function seedLoans(t: TestBackend) {
    vi.useFakeTimers();
    at("2026-09-01T00:00:00Z");
    const { adminId, memberId } = await seedAdminAndMember(t);
    const toolId = await createTool(t, { ownerId: memberId, name: "Family tent" });
    const parties = { toolId, borrowerId: adminId, lenderId: memberId };
    const requestedId = await createLoan(t, { ...parties, status: "requested" });
    // Its start reminder is due tomorrow.
    const startsTomorrowId = await createLoan(t, {
      ...parties,
      status: "approved",
      startDate: "2026-12-03",
      endDate: "2026-12-10",
    });
    return { requestedId, startsTomorrowId };
  }

  async function logFailure(
    t: TestBackend,
    failure: Omit<Doc<"automationFailures">, "_id" | "_creationTime" | "type"> & {
      type?: Doc<"automationFailures">["type"];
    },
  ) {
    return t.run((ctx) =>
      ctx.db.insert("automationFailures", { type: "request_notification", ...failure }),
    );
  }

  it("counts outcomes in the window, queued retries and today's and tomorrow's reminders", async () => {
    const t = convexTest(schema, modules);
    const { requestedId: loanId } = await seedLoans(t);

    at("2026-10-01T10:00:00Z");
    await createAutomationEvent(t, { loanId, status: "sent" });
    at("2026-11-20T10:00:00Z");
    await createAutomationEvent(t, { loanId, status: "sent" });
    await createAutomationEvent(t, { loanId, status: "failed" });
    at("2026-12-01T10:00:00Z");
    await createAutomationEvent(t, { loanId, type: "overdue_reminder", status: "sent" });
    at("2026-12-02T08:00:00Z");
    await createAutomationEvent(t, { loanId, type: "due_soon_reminder", status: "sent" });
    await createAutomationEvent(t, { loanId, type: "overdue_reminder", status: "failed" });

    // Recovered: a retry was scheduled and the notification then went out.
    await logFailure(t, {
      loanId,
      idempotencyKey: "recovered",
      attempt: 1,
      reason: "http_error",
      httpStatus: 503,
      willRetry: true,
    });
    await createAutomationEvent(t, { loanId, idempotencyKey: "recovered", status: "sent" });
    // Still waiting on its second attempt.
    await logFailure(t, {
      loanId,
      idempotencyKey: "waiting",
      attempt: 1,
      reason: "network_error",
      willRetry: true,
    });

    const health = await t.withIdentity(ADMIN).query(api.admin.getAutomationHealth, UTC);

    expect(health).toMatchObject({
      deliveredCount: 4,
      queuedCount: 1,
      failedCount: 2,
      failedAttemptCount: 2,
      remindersSentToday: 1,
      remindersDueTomorrow: 1,
      isTruncated: false,
    });
  });

  it("lists the latest failures first with the tool name and no recipient data", async () => {
    const t = convexTest(schema, modules);
    const { requestedId: loanId } = await seedLoans(t);
    at("2026-12-01T10:00:00Z");
    await logFailure(t, {
      loanId,
      idempotencyKey: "first",
      attempt: 1,
      reason: "http_error",
      httpStatus: 503,
      willRetry: true,
    });
    at("2026-12-01T10:01:00Z");
    const lastId = await logFailure(t, {
      loanId,
      idempotencyKey: "first",
      attempt: 2,
      reason: "network_error",
      willRetry: false,
    });

    const { recentFailures } = await t
      .withIdentity(ADMIN)
      .query(api.admin.getAutomationHealth, UTC);

    expect(recentFailures).toHaveLength(2);
    expect(recentFailures[0]).toEqual({
      _id: lastId,
      failedAt: new Date("2026-12-01T10:01:00Z").getTime(),
      type: "request_notification",
      attempt: 2,
      reason: "network_error",
      httpStatus: null,
      willRetry: false,
      toolName: "Family tent",
    });
    expect(recentFailures[1]).toMatchObject({ attempt: 1, httpStatus: 503 });
  });

  it(`shows at most ${AUTOMATION_FAILURE_LOG_LIMIT} failures in the log`, async () => {
    const t = convexTest(schema, modules);
    const { requestedId: loanId } = await seedLoans(t);
    at("2026-12-01T10:00:00Z");
    for (let attempt = 1; attempt <= AUTOMATION_FAILURE_LOG_LIMIT + 1; attempt++) {
      await logFailure(t, {
        loanId,
        idempotencyKey: `key-${attempt}`,
        attempt: 1,
        reason: "http_error",
        httpStatus: 500,
        willRetry: false,
      });
    }

    const health = await t.withIdentity(ADMIN).query(api.admin.getAutomationHealth, UTC);

    expect(health.recentFailures).toHaveLength(AUTOMATION_FAILURE_LOG_LIMIT);
    expect(health.failedAttemptCount).toBe(AUTOMATION_FAILURE_LOG_LIMIT + 1);
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);

    await expect(t.query(api.admin.getAutomationHealth, UTC)).rejects.toThrow(/UNAUTHENTICATED/);
  });

  it("rejects a caller who is not an admin", async () => {
    const t = convexTest(schema, modules);
    await seedAdminAndMember(t);

    await expect(t.withIdentity(MEMBER).query(api.admin.getAutomationHealth, UTC)).rejects.toThrow(
      /FORBIDDEN/,
    );
  });

  it.each([
    ["an invalid day", { today: "2026-13-40", timezoneOffsetMinutes: 0 }],
    ["an impossible time zone", { today: TODAY, timezoneOffsetMinutes: 99_999 }],
  ])("rejects %s", async (_, args) => {
    const t = convexTest(schema, modules);
    await seedAdminAndMember(t);

    await expect(t.withIdentity(ADMIN).query(api.admin.getAutomationHealth, args)).rejects.toThrow(
      /INVALID_INPUT/,
    );
  });
});

describe("admin.listAutomationDetails", () => {
  const TODAY = "2026-12-02";
  const UTC = { today: TODAY, timezoneOffsetMinutes: 0 };

  afterEach(() => {
    vi.useRealTimers();
  });

  async function seedLoan(t: TestBackend) {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
    const lenderId = await createUser(t, {
      clerkId: ADMIN.subject,
      name: "Ada Admin",
      role: "admin",
    });
    const borrowerId = await createUser(t, {
      clerkId: MEMBER.subject,
      name: "Mia Member",
      email: "mia@example.test",
    });
    const toolId = await createTool(t, { ownerId: lenderId, name: "Family tent" });
    const loanId = await createLoan(t, {
      toolId,
      borrowerId,
      lenderId,
      status: "approved",
      startDate: "2026-12-03",
      endDate: "2026-12-10",
    });
    return { loanId, lenderId, borrowerId };
  }

  function details(t: TestBackend, args: FunctionArgs<typeof api.admin.listAutomationDetails>) {
    return t.withIdentity(ADMIN).query(api.admin.listAutomationDetails, args);
  }

  it("describes a delivered notification: message trigger, recipient and loan", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);
    const eventId = await createAutomationEvent(t, {
      loanId,
      idempotencyKey: `request_notification:${loanId}:approved`,
    });

    const { items, isTruncated } = await t
      .withIdentity(ADMIN)
      .query(api.admin.listAutomationDetails, { ...UTC, kind: "delivered" });

    expect(isTruncated).toBe(false);
    expect(items).toEqual([
      {
        id: eventId,
        loanId,
        type: "request_notification",
        outcome: "sent",
        at: (await t.run((ctx) => ctx.db.get("automationEvents", eventId)))?._creationTime,
        notifiedStatus: "approved",
        recipientRole: "borrower",
        recipientName: "Mia Member",
        toolName: "Family tent",
        startDate: "2026-12-03",
        endDate: "2026-12-10",
        failure: null,
      },
    ]);
  });

  it("sends a new request notice to the lender", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);
    await createAutomationEvent(t, {
      loanId,
      status: "failed",
      idempotencyKey: `request_notification:${loanId}:requested`,
    });

    const [item] = (await details(t, { ...UTC, kind: "failed" })).items;

    expect(item).toMatchObject({ recipientRole: "lender", recipientName: "Ada Admin" });
  });

  it("lists queued notifications with their last failed attempt", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);
    const idempotencyKey = `request_notification:${loanId}:approved`;
    await t.run((ctx) =>
      ctx.db.insert("automationFailures", {
        loanId,
        type: "request_notification",
        idempotencyKey,
        attempt: 1,
        reason: "http_error",
        httpStatus: 503,
        willRetry: true,
      }),
    );

    const queued = await details(t, { ...UTC, kind: "queued" });
    const attempts = await details(t, { ...UTC, kind: "failed_attempts" });

    expect(queued.items).toMatchObject([
      {
        outcome: "queued",
        notifiedStatus: "approved",
        failure: { attempt: 1, reason: "http_error", httpStatus: 503, willRetry: true },
      },
    ]);
    expect(attempts.items).toMatchObject([{ outcome: "failed" }]);
  });

  it("lists reminders sent today to the borrower", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);
    await createAutomationEvent(t, { loanId, type: "overdue_reminder" });
    vi.setSystemTime(new Date("2026-12-02T08:00:00Z"));
    await createAutomationEvent(t, { loanId, type: "due_soon_reminder" });

    const { items } = await details(t, { ...UTC, kind: "reminders_today" });

    expect(items).toMatchObject([
      {
        type: "due_soon_reminder",
        notifiedStatus: null,
        recipientRole: "borrower",
        recipientName: "Mia Member",
      },
    ]);
  });

  it("lists reminders due tomorrow without contact details", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);

    const { items } = await details(t, { ...UTC, kind: "reminders_tomorrow" });

    expect(items).toEqual([
      {
        id: `loan_started_reminder:${loanId}:2026-12-03`,
        loanId,
        type: "loan_started_reminder",
        outcome: "scheduled",
        at: null,
        notifiedStatus: null,
        recipientRole: "borrower",
        recipientName: "Mia Member",
        toolName: "Family tent",
        startDate: "2026-12-03",
        endDate: "2026-12-10",
        failure: null,
      },
    ]);
    expect(JSON.stringify(items)).not.toContain("@example.test");
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);

    await expect(
      t.query(api.admin.listAutomationDetails, { ...UTC, kind: "delivered" }),
    ).rejects.toThrow(/UNAUTHENTICATED/);
  });

  it("rejects a caller who is not an admin", async () => {
    const t = convexTest(schema, modules);
    await seedAdminAndMember(t);

    await expect(
      t.withIdentity(MEMBER).query(api.admin.listAutomationDetails, { ...UTC, kind: "delivered" }),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it("rejects an invalid day", async () => {
    const t = convexTest(schema, modules);
    await seedAdminAndMember(t);

    await expect(
      t.withIdentity(ADMIN).query(api.admin.listAutomationDetails, {
        today: "2026-13-40",
        timezoneOffsetMinutes: 0,
        kind: "delivered",
      }),
    ).rejects.toThrow(/INVALID_INPUT/);
  });
});

describe("admin.listLoanAutomation", () => {
  async function seedLoan(t: TestBackend) {
    const { adminId, memberId } = await seedAdminAndMember(t);
    const toolId = await createTool(t, { ownerId: memberId, name: "Family tent" });
    const parties = {
      toolId,
      borrowerId: adminId,
      lenderId: memberId,
      status: "approved" as const,
    };
    return { loanId: await createLoan(t, parties), otherLoanId: await createLoan(t, parties) };
  }

  it("lists every event of the loan, newest first, described for the admin", async () => {
    const t = convexTest(schema, modules);
    const { loanId, otherLoanId } = await seedLoan(t);
    await createAutomationEvent(t, {
      loanId,
      idempotencyKey: `request_notification:${loanId}:requested`,
    });
    await createAutomationEvent(t, { loanId, type: "overdue_reminder", status: "failed" });
    await createAutomationEvent(t, { loanId: otherLoanId });

    const { items, isTruncated } = await t
      .withIdentity(ADMIN)
      .query(api.admin.listLoanAutomation, { loanId });

    expect(isTruncated).toBe(false);
    expect(items).toMatchObject([
      { type: "overdue_reminder", outcome: "failed", recipientRole: "borrower" },
      {
        type: "request_notification",
        outcome: "sent",
        notifiedStatus: "requested",
        recipientRole: "lender",
        recipientName: "Mia Member",
        toolName: "Family tent",
      },
    ]);
  });

  it(`returns at most ${LOAN_AUTOMATION_LIMIT} events and says so`, async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);
    for (let index = 0; index <= LOAN_AUTOMATION_LIMIT; index++) {
      await createAutomationEvent(t, { loanId });
    }

    const result = await t.withIdentity(ADMIN).query(api.admin.listLoanAutomation, { loanId });

    expect(result.items).toHaveLength(LOAN_AUTOMATION_LIMIT);
    expect(result.isTruncated).toBe(true);
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);

    await expect(t.query(api.admin.listLoanAutomation, { loanId })).rejects.toThrow(
      /UNAUTHENTICATED/,
    );
  });

  it("rejects a caller who is not an admin", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);

    await expect(
      t.withIdentity(MEMBER).query(api.admin.listLoanAutomation, { loanId }),
    ).rejects.toThrow(/FORBIDDEN/);
  });
});
