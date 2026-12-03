/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { ADMIN_LOANS_LIMIT, ADMIN_TOOLS_LIMIT, ADMIN_USERS_LIMIT } from "./lib/constants";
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
