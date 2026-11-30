/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { CATALOG_TOOLS_LIMIT, PUBLIC_TOOLS_LIMIT } from "./lib/constants";
import schema from "./schema";
import { createLoan, createTool, createUser } from "./test.factories";

const modules = import.meta.glob("./**/*.ts");

describe("tools.listPublic", () => {
  it("returns only name and category, without owner data", async () => {
    const t = convexTest(schema, modules);
    const ownerId = await createUser(t);
    await createTool(t, { ownerId, name: "Cordless drill", category: "power_tools" });

    const tools = await t.query(api.tools.listPublic, {});

    expect(tools).toEqual([{ name: "Cordless drill", category: "power_tools" }]);
  });

  it("is available to signed-out visitors", async () => {
    const t = convexTest(schema, modules);
    const ownerId = await createUser(t);
    await createTool(t, { ownerId });

    const tools = await t.query(api.tools.listPublic, {});

    expect(tools).toHaveLength(1);
  });

  it("excludes inactive listings", async () => {
    const t = convexTest(schema, modules);
    const ownerId = await createUser(t);
    await createTool(t, { ownerId, name: "Tent", isActive: true });
    await createTool(t, { ownerId, name: "Removed ladder", isActive: false });

    const tools = await t.query(api.tools.listPublic, {});

    expect(tools.map((tool) => tool.name)).toEqual(["Tent"]);
  });

  it(`returns at most ${PUBLIC_TOOLS_LIMIT} tools`, async () => {
    const t = convexTest(schema, modules);
    const ownerId = await createUser(t);
    for (let index = 0; index <= PUBLIC_TOOLS_LIMIT; index++) {
      await createTool(t, { ownerId, name: `Tool ${index}` });
    }

    const tools = await t.query(api.tools.listPublic, {});

    expect(tools).toHaveLength(PUBLIC_TOOLS_LIMIT);
  });
});

describe("tools.listCatalog", () => {
  const OWNER = { subject: "user_owner" };
  const BORROWER = { subject: "user_borrower" };
  const TODAY = { from: "2026-11-26", to: "2026-11-26" };

  async function seedOwnerAndBorrower(t: ReturnType<typeof convexTest>) {
    const ownerId = await createUser(t, { clerkId: OWNER.subject });
    const borrowerId = await createUser(t, { clerkId: BORROWER.subject });
    return { ownerId, borrowerId };
  }

  it("returns catalog fields and availability, without owner data", async () => {
    const t = convexTest(schema, modules);
    const { ownerId } = await seedOwnerAndBorrower(t);
    const toolId = await createTool(t, {
      ownerId,
      name: "Cordless drill",
      category: "power_tools",
      condition: "good",
      description: "18V, two batteries.",
    });

    const tools = await t.withIdentity(BORROWER).query(api.tools.listCatalog, TODAY);

    expect(tools).toEqual([
      {
        _id: toolId,
        name: "Cordless drill",
        category: "power_tools",
        condition: "good",
        description: "18V, two batteries.",
        isAvailable: true,
        isOwnTool: false,
      },
    ]);
  });

  it("rejects unauthenticated callers", async () => {
    const t = convexTest(schema, modules);

    await expect(t.query(api.tools.listCatalog, TODAY)).rejects.toThrow(/UNAUTHENTICATED/);
  });

  it("rejects callers whose profile has not been synced yet", async () => {
    const t = convexTest(schema, modules);

    await expect(
      t.withIdentity({ subject: "user_unsynced" }).query(api.tools.listCatalog, TODAY),
    ).rejects.toThrow(/NOT_FOUND/);
  });

  it("rejects an invalid date range", async () => {
    const t = convexTest(schema, modules);
    await seedOwnerAndBorrower(t);

    await expect(
      t
        .withIdentity(BORROWER)
        .query(api.tools.listCatalog, { from: "2026-12-05", to: "2026-12-01" }),
    ).rejects.toThrow(/INVALID_INPUT/);
  });

  it("excludes inactive listings", async () => {
    const t = convexTest(schema, modules);
    const { ownerId } = await seedOwnerAndBorrower(t);
    await createTool(t, { ownerId, name: "Tent" });
    await createTool(t, { ownerId, name: "Removed ladder", isActive: false });

    const tools = await t.withIdentity(BORROWER).query(api.tools.listCatalog, TODAY);

    expect(tools.map((tool) => tool.name)).toEqual(["Tent"]);
  });

  it("marks a tool unavailable when an approved loan overlaps the range", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId } = await seedOwnerAndBorrower(t);
    const toolId = await createTool(t, { ownerId });
    await createLoan(t, {
      toolId,
      borrowerId,
      lenderId: ownerId,
      startDate: "2026-12-10",
      endDate: "2026-12-12",
    });

    const tools = await t
      .withIdentity(BORROWER)
      .query(api.tools.listCatalog, { from: "2026-12-12", to: "2026-12-14" });

    expect(tools[0]?.isAvailable).toBe(false);
  });

  it.each(["requested", "declined", "returned", "cancelled"] as const)(
    "keeps a tool available when the overlapping loan is %s",
    async (status) => {
      const t = convexTest(schema, modules);
      const { ownerId, borrowerId } = await seedOwnerAndBorrower(t);
      const toolId = await createTool(t, { ownerId });
      await createLoan(t, { toolId, borrowerId, lenderId: ownerId, status });

      const tools = await t
        .withIdentity(BORROWER)
        .query(api.tools.listCatalog, { from: "2026-12-10", to: "2026-12-12" });

      expect(tools[0]?.isAvailable).toBe(true);
    },
  );

  it("keeps a tool available when the approved loan is outside the range", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId } = await seedOwnerAndBorrower(t);
    const toolId = await createTool(t, { ownerId });
    await createLoan(t, { toolId, borrowerId, lenderId: ownerId });

    const tools = await t
      .withIdentity(BORROWER)
      .query(api.tools.listCatalog, { from: "2026-12-13", to: "2026-12-20" });

    expect(tools[0]?.isAvailable).toBe(true);
  });

  it("flags the caller's own listings", async () => {
    const t = convexTest(schema, modules);
    const { ownerId } = await seedOwnerAndBorrower(t);
    await createTool(t, { ownerId });

    const tools = await t.withIdentity(OWNER).query(api.tools.listCatalog, TODAY);

    expect(tools[0]?.isOwnTool).toBe(true);
  });

  it(`returns at most ${CATALOG_TOOLS_LIMIT} tools`, async () => {
    const t = convexTest(schema, modules);
    const { ownerId } = await seedOwnerAndBorrower(t);
    for (let index = 0; index <= CATALOG_TOOLS_LIMIT; index++) {
      await createTool(t, { ownerId, name: `Tool ${index}` });
    }

    const tools = await t.withIdentity(BORROWER).query(api.tools.listCatalog, TODAY);

    expect(tools).toHaveLength(CATALOG_TOOLS_LIMIT);
  });
});
