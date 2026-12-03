/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  ADMIN_DASHBOARD_LOANS_LIMIT,
  ADMIN_LOANS_LIMIT,
  ADMIN_TOOLS_LIMIT,
  ADMIN_USERS_LIMIT,
} from "./lib/constants";
import schema from "./schema";
import { createLoan, createTool, createUser } from "./test.factories";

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
        ownerName: "Mia Member",
        isOwnerTrusted: true,
      },
    ]);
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
      borrowerName: "Ada Admin",
      lenderName: "Mia Member",
    });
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
          borrowerName: "Ada Admin",
          lenderName: "Mia Member",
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
