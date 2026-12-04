/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  CATALOG_TOOLS_LIMIT,
  PUBLIC_TOOLS_LIMIT,
  TOOL_DESCRIPTION_MAX_LENGTH,
  TOOL_IMAGE_MAX_BYTES,
  TOOL_IMAGES_MAX,
  TOOL_NAME_MAX_LENGTH,
} from "./lib/constants";
import schema from "./schema";
import { createLoan, createTool, createUser, storeImage } from "./test.factories";

const modules = import.meta.glob("./**/*.ts");

async function imageUrl(t: ReturnType<typeof convexTest>, storageId: Id<"_storage">) {
  return t.run((ctx) => ctx.storage.getUrl(storageId));
}

async function fileExists(t: ReturnType<typeof convexTest>, storageId: Id<"_storage">) {
  return (await t.run((ctx) => ctx.db.system.get("_storage", storageId))) !== null;
}

describe("tools.listPublic", () => {
  it("returns only name, category and cover photo, without owner or storage ids", async () => {
    const t = convexTest(schema, modules);
    const ownerId = await createUser(t);
    const cover = await storeImage(t, { content: "cover" });
    const second = await storeImage(t, { content: "second" });
    await createTool(t, {
      ownerId,
      name: "Cordless drill",
      category: "power_tools",
      imageIds: [cover, second],
    });

    const tools = await t.query(api.tools.listPublic, {});

    expect(tools).toEqual([
      { name: "Cordless drill", category: "power_tools", imageUrl: await imageUrl(t, cover) },
    ]);
  });

  it("returns a null cover for a tool without photos", async () => {
    const t = convexTest(schema, modules);
    const ownerId = await createUser(t);
    await createTool(t, { ownerId, imageIds: [] });

    const [tool] = await t.query(api.tools.listPublic, {});

    expect(tool.imageUrl).toBeNull();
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
    const cover = await storeImage(t, { content: "cover" });
    const toolId = await createTool(t, {
      ownerId,
      name: "Cordless drill",
      category: "power_tools",
      condition: "good",
      description: "18V, two batteries.",
      imageIds: [cover, await storeImage(t, { content: "side" })],
    });

    const tools = await t.withIdentity(BORROWER).query(api.tools.listCatalog, TODAY);

    expect(tools).toEqual([
      {
        _id: toolId,
        name: "Cordless drill",
        category: "power_tools",
        condition: "good",
        description: "18V, two batteries.",
        imageUrl: await imageUrl(t, cover),
        isAvailable: true,
        isOwnerTrusted: false,
      },
    ]);
  });

  it("flags tools whose owner is a Trusted Lender", async () => {
    const t = convexTest(schema, modules);
    const { ownerId } = await seedOwnerAndBorrower(t);
    const strangerId = await createUser(t);
    await t.run((ctx) => ctx.db.patch("users", ownerId, { isTrustedLender: true }));
    await createTool(t, { ownerId, name: "Trusted drill" });
    await createTool(t, { ownerId: strangerId, name: "Plain saw" });

    const tools = await t.withIdentity(BORROWER).query(api.tools.listCatalog, TODAY);

    expect(tools.map(({ name, isOwnerTrusted }) => ({ name, isOwnerTrusted }))).toEqual([
      { name: "Plain saw", isOwnerTrusted: false },
      { name: "Trusted drill", isOwnerTrusted: true },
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

  it("leaves out the caller's own listings", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId } = await seedOwnerAndBorrower(t);
    await createTool(t, { ownerId, name: "Owner drill" });
    await createTool(t, { ownerId: borrowerId, name: "Borrower ladder" });

    const tools = await t.withIdentity(OWNER).query(api.tools.listCatalog, TODAY);

    expect(tools.map((tool) => tool.name)).toEqual(["Borrower ladder"]);
  });

  it("still fills the limit with other members' tools when the caller lists many", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId } = await seedOwnerAndBorrower(t);
    for (let index = 0; index < CATALOG_TOOLS_LIMIT; index++) {
      await createTool(t, { ownerId: borrowerId, name: `Borrower tool ${index}` });
    }
    for (let index = 0; index < CATALOG_TOOLS_LIMIT; index++) {
      await createTool(t, { ownerId, name: `Owner tool ${index}` });
    }

    const tools = await t.withIdentity(OWNER).query(api.tools.listCatalog, TODAY);

    expect(tools).toHaveLength(CATALOG_TOOLS_LIMIT);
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

const OWNER = { subject: "user_owner" };
const STRANGER = { subject: "user_stranger" };
const DRILL_INPUT = {
  name: "Cordless drill",
  category: "power_tools",
  condition: "good",
  description: "18V with two batteries.",
} as const;

async function seedOwnerAndStranger(t: ReturnType<typeof convexTest>) {
  const ownerId = await createUser(t, { clerkId: OWNER.subject });
  const strangerId = await createUser(t, { clerkId: STRANGER.subject });
  return { ownerId, strangerId };
}

async function getTool(t: ReturnType<typeof convexTest>, toolId: Id<"tools">) {
  return t.run((ctx) => ctx.db.get("tools", toolId));
}

async function storeImages(t: ReturnType<typeof convexTest>, count: number) {
  const imageIds: Id<"_storage">[] = [];
  for (let index = 0; index < count; index++) {
    imageIds.push(await storeImage(t, { content: `photo ${index}` }));
  }
  return imageIds;
}

describe("tools.listMyListings", () => {
  it("returns only the caller's active listings, newest first", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, strangerId } = await seedOwnerAndStranger(t);
    await createTool(t, { ownerId, name: "Ladder" });
    await createTool(t, { ownerId, name: "Removed rake", isActive: false });
    await createTool(t, { ownerId: strangerId, name: "Stranger's saw" });
    const front = await storeImage(t, { content: "front" });
    const inside = await storeImage(t, { content: "inside" });
    const tentId = await createTool(t, {
      ownerId,
      name: "Tent",
      category: "camping",
      condition: "fair",
      description: "Sleeps four.",
      imageIds: [front, inside],
    });

    const listings = await t.withIdentity(OWNER).query(api.tools.listMyListings, {});

    expect(listings.map((tool) => tool.name)).toEqual(["Tent", "Ladder"]);
    expect(listings[0]).toEqual({
      _id: tentId,
      name: "Tent",
      category: "camping",
      condition: "fair",
      description: "Sleeps four.",
      images: [
        { storageId: front, url: await imageUrl(t, front) },
        { storageId: inside, url: await imageUrl(t, inside) },
      ],
      isOwnerTrusted: false,
    });
  });

  it("flags the listings of a Trusted Lender", async () => {
    const t = convexTest(schema, modules);
    const { ownerId } = await seedOwnerAndStranger(t);
    await t.run((ctx) => ctx.db.patch("users", ownerId, { isTrustedLender: true }));
    await createTool(t, { ownerId });

    const [listing] = await t.withIdentity(OWNER).query(api.tools.listMyListings, {});

    expect(listing.isOwnerTrusted).toBe(true);
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);

    await expect(t.query(api.tools.listMyListings, {})).rejects.toThrow(/UNAUTHENTICATED/);
  });
});

describe("tools.generateImageUploadUrl", () => {
  it("returns an upload URL to a signed-in member", async () => {
    const t = convexTest(schema, modules);
    await seedOwnerAndStranger(t);

    const url = await t.withIdentity(OWNER).mutation(api.tools.generateImageUploadUrl, {});

    expect(url).toMatch(/^https:\/\//);
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);

    await expect(t.mutation(api.tools.generateImageUploadUrl, {})).rejects.toThrow(
      /UNAUTHENTICATED/,
    );
  });
});

describe("tools.createTool", () => {
  it("creates an active listing owned by the caller, with trimmed text", async () => {
    const t = convexTest(schema, modules);
    const { ownerId } = await seedOwnerAndStranger(t);
    const imageIds = [await storeImage(t)];

    const toolId = await t.withIdentity(OWNER).mutation(api.tools.createTool, {
      ...DRILL_INPUT,
      name: "  Cordless drill  ",
      description: " 18V with two batteries. ",
      imageIds,
    });

    expect(await getTool(t, toolId)).toMatchObject({
      ...DRILL_INPUT,
      imageIds,
      ownerId,
      isActive: true,
    });
  });

  it(`keeps up to ${TOOL_IMAGES_MAX} photos in the order they were sent`, async () => {
    const t = convexTest(schema, modules);
    await seedOwnerAndStranger(t);
    const imageIds = await storeImages(t, TOOL_IMAGES_MAX);

    const toolId = await t
      .withIdentity(OWNER)
      .mutation(api.tools.createTool, { ...DRILL_INPUT, imageIds });

    expect((await getTool(t, toolId))?.imageIds).toEqual(imageIds);
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);
    const imageIds = [await storeImage(t)];

    await expect(t.mutation(api.tools.createTool, { ...DRILL_INPUT, imageIds })).rejects.toThrow(
      /UNAUTHENTICATED/,
    );
  });

  it.each([
    ["a blank name", { name: "   " }],
    ["a name over the limit", { name: "x".repeat(TOOL_NAME_MAX_LENGTH + 1) }],
    ["a blank description", { description: "  " }],
    ["a description over the limit", { description: "x".repeat(TOOL_DESCRIPTION_MAX_LENGTH + 1) }],
  ])("rejects %s", async (_case, override) => {
    const t = convexTest(schema, modules);
    await seedOwnerAndStranger(t);
    const imageIds = [await storeImage(t)];

    await expect(
      t
        .withIdentity(OWNER)
        .mutation(api.tools.createTool, { ...DRILL_INPUT, imageIds, ...override }),
    ).rejects.toThrow(/INVALID_INPUT/);
  });

  it("rejects a listing without photos", async () => {
    const t = convexTest(schema, modules);
    await seedOwnerAndStranger(t);

    await expect(
      t.withIdentity(OWNER).mutation(api.tools.createTool, { ...DRILL_INPUT, imageIds: [] }),
    ).rejects.toThrow(/INVALID_IMAGE/);
  });

  it(`rejects more than ${TOOL_IMAGES_MAX} photos`, async () => {
    const t = convexTest(schema, modules);
    await seedOwnerAndStranger(t);
    const imageIds = await storeImages(t, TOOL_IMAGES_MAX + 1);

    await expect(
      t.withIdentity(OWNER).mutation(api.tools.createTool, { ...DRILL_INPUT, imageIds }),
    ).rejects.toThrow(/INVALID_IMAGE/);
  });

  it("rejects the same photo sent twice", async () => {
    const t = convexTest(schema, modules);
    await seedOwnerAndStranger(t);
    const imageId = await storeImage(t);

    await expect(
      t
        .withIdentity(OWNER)
        .mutation(api.tools.createTool, { ...DRILL_INPUT, imageIds: [imageId, imageId] }),
    ).rejects.toThrow(/INVALID_IMAGE/);
  });

  it("rejects a photo that is no longer stored", async () => {
    const t = convexTest(schema, modules);
    await seedOwnerAndStranger(t);
    const imageId = await storeImage(t);
    await t.run((ctx) => ctx.storage.delete(imageId));

    await expect(
      t.withIdentity(OWNER).mutation(api.tools.createTool, { ...DRILL_INPUT, imageIds: [imageId] }),
    ).rejects.toThrow(/INVALID_IMAGE/);
  });

  it.each([
    ["a file that is not an image", { type: "text/plain" }],
    ["an unsupported image type", { type: "image/gif" }],
    ["a photo over the size limit", { size: TOOL_IMAGE_MAX_BYTES + 1 }],
  ])("rejects %s", async (_case, file) => {
    const t = convexTest(schema, modules);
    await seedOwnerAndStranger(t);
    const imageIds = [await storeImage(t, file)];

    await expect(
      t.withIdentity(OWNER).mutation(api.tools.createTool, { ...DRILL_INPUT, imageIds }),
    ).rejects.toThrow(/INVALID_IMAGE/);
  });
});

describe("tools.updateTool", () => {
  it("lets the owner change every editable field", async () => {
    const t = convexTest(schema, modules);
    const { ownerId } = await seedOwnerAndStranger(t);
    const imageIds = [await storeImage(t)];
    const toolId = await createTool(t, { ownerId, imageIds });

    await t
      .withIdentity(OWNER)
      .mutation(api.tools.updateTool, { toolId, ...DRILL_INPUT, imageIds });

    expect(await getTool(t, toolId)).toMatchObject({ ...DRILL_INPUT, ownerId, isActive: true });
  });

  it("replaces the photos and deletes only the files that were dropped", async () => {
    const t = convexTest(schema, modules);
    const { ownerId } = await seedOwnerAndStranger(t);
    const [kept, dropped, added] = await storeImages(t, 3);
    const toolId = await createTool(t, { ownerId, imageIds: [kept, dropped] });

    await t
      .withIdentity(OWNER)
      .mutation(api.tools.updateTool, { toolId, ...DRILL_INPUT, imageIds: [added, kept] });

    expect((await getTool(t, toolId))?.imageIds).toEqual([added, kept]);
    expect(await fileExists(t, kept)).toBe(true);
    expect(await fileExists(t, added)).toBe(true);
    expect(await fileExists(t, dropped)).toBe(false);
  });

  it("rejects removing every photo and keeps the existing ones", async () => {
    const t = convexTest(schema, modules);
    const { ownerId } = await seedOwnerAndStranger(t);
    const imageIds = [await storeImage(t)];
    const toolId = await createTool(t, { ownerId, imageIds });

    await expect(
      t
        .withIdentity(OWNER)
        .mutation(api.tools.updateTool, { toolId, ...DRILL_INPUT, imageIds: [] }),
    ).rejects.toThrow(/INVALID_IMAGE/);
    expect((await getTool(t, toolId))?.imageIds).toEqual(imageIds);
    expect(await fileExists(t, imageIds[0])).toBe(true);
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);
    const { ownerId } = await seedOwnerAndStranger(t);
    const imageIds = [await storeImage(t)];
    const toolId = await createTool(t, { ownerId, imageIds });

    await expect(
      t.mutation(api.tools.updateTool, { toolId, ...DRILL_INPUT, imageIds }),
    ).rejects.toThrow(/UNAUTHENTICATED/);
  });

  it("rejects a caller who does not own the tool", async () => {
    const t = convexTest(schema, modules);
    const { ownerId } = await seedOwnerAndStranger(t);
    const imageIds = [await storeImage(t)];
    const toolId = await createTool(t, { ownerId, name: "Ladder", imageIds });

    await expect(
      t.withIdentity(STRANGER).mutation(api.tools.updateTool, { toolId, ...DRILL_INPUT, imageIds }),
    ).rejects.toThrow(/FORBIDDEN/);
    expect((await getTool(t, toolId))?.name).toBe("Ladder");
    expect(await fileExists(t, imageIds[0])).toBe(true);
  });

  it("reports a removed listing as missing", async () => {
    const t = convexTest(schema, modules);
    const { ownerId } = await seedOwnerAndStranger(t);
    const imageIds = [await storeImage(t)];
    const toolId = await createTool(t, { ownerId, isActive: false, imageIds });

    await expect(
      t.withIdentity(OWNER).mutation(api.tools.updateTool, { toolId, ...DRILL_INPUT, imageIds }),
    ).rejects.toThrow(/NOT_FOUND/);
  });

  it("rejects invalid text", async () => {
    const t = convexTest(schema, modules);
    const { ownerId } = await seedOwnerAndStranger(t);
    const imageIds = [await storeImage(t)];
    const toolId = await createTool(t, { ownerId, imageIds });

    await expect(
      t
        .withIdentity(OWNER)
        .mutation(api.tools.updateTool, { toolId, ...DRILL_INPUT, imageIds, name: "" }),
    ).rejects.toThrow(/INVALID_INPUT/);
  });
});

describe("tools.removeTool", () => {
  it("deactivates the listing and cancels its pending requests", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, strangerId } = await seedOwnerAndStranger(t);
    const toolId = await createTool(t, { ownerId });
    const pendingId = await createLoan(t, {
      toolId,
      borrowerId: strangerId,
      lenderId: ownerId,
      status: "requested",
    });
    const returnedId = await createLoan(t, {
      toolId,
      borrowerId: strangerId,
      lenderId: ownerId,
      status: "returned",
    });

    await t.withIdentity(OWNER).mutation(api.tools.removeTool, { toolId });

    expect((await getTool(t, toolId))?.isActive).toBe(false);
    const [pending, returned] = await t.run((ctx) =>
      Promise.all([ctx.db.get("loans", pendingId), ctx.db.get("loans", returnedId)]),
    );
    expect(pending?.status).toBe("cancelled");
    expect(returned?.status).toBe("returned");
  });

  it("refuses while an approved loan has not been returned", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, strangerId } = await seedOwnerAndStranger(t);
    const toolId = await createTool(t, { ownerId });
    await createLoan(t, { toolId, borrowerId: strangerId, lenderId: ownerId, status: "approved" });
    const pendingId = await createLoan(t, {
      toolId,
      borrowerId: strangerId,
      lenderId: ownerId,
      status: "requested",
    });

    await expect(t.withIdentity(OWNER).mutation(api.tools.removeTool, { toolId })).rejects.toThrow(
      /TOOL_ON_LOAN/,
    );
    expect((await getTool(t, toolId))?.isActive).toBe(true);
    expect((await t.run((ctx) => ctx.db.get("loans", pendingId)))?.status).toBe("requested");
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);
    const { ownerId } = await seedOwnerAndStranger(t);
    const toolId = await createTool(t, { ownerId });

    await expect(t.mutation(api.tools.removeTool, { toolId })).rejects.toThrow(/UNAUTHENTICATED/);
  });

  it("rejects a caller who does not own the tool", async () => {
    const t = convexTest(schema, modules);
    const { ownerId } = await seedOwnerAndStranger(t);
    const toolId = await createTool(t, { ownerId });

    await expect(
      t.withIdentity(STRANGER).mutation(api.tools.removeTool, { toolId }),
    ).rejects.toThrow(/FORBIDDEN/);
    expect((await getTool(t, toolId))?.isActive).toBe(true);
  });

  it("reports an already removed listing as missing", async () => {
    const t = convexTest(schema, modules);
    const { ownerId } = await seedOwnerAndStranger(t);
    const toolId = await createTool(t, { ownerId, isActive: false });

    await expect(t.withIdentity(OWNER).mutation(api.tools.removeTool, { toolId })).rejects.toThrow(
      /NOT_FOUND/,
    );
  });
});
