/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, expectTypeOf, it } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { createUser } from "./test.factories";

const modules = import.meta.glob("./**/*.ts");

const ALICE = { subject: "user_alice", name: "Alice Doe", email: "alice@example.test" };

describe("users.syncCurrentUser", () => {
  it("creates the user from the JWT identity with default role and trust", async () => {
    const t = convexTest(schema, modules);

    const userId = await t.withIdentity(ALICE).mutation(api.users.syncCurrentUser, {});

    const user = await t.run((ctx) => ctx.db.get(userId));
    expect(user).toMatchObject({
      clerkId: ALICE.subject,
      name: ALICE.name,
      email: ALICE.email,
      role: "user",
      isTrustedLender: false,
    });
  });

  it("does not create a duplicate when called twice for the same identity", async () => {
    const t = convexTest(schema, modules);
    const asAlice = t.withIdentity(ALICE);

    const firstId = await asAlice.mutation(api.users.syncCurrentUser, {});
    const secondId = await asAlice.mutation(api.users.syncCurrentUser, {});

    const users = await t.run((ctx) => ctx.db.query("users").collect());
    expect(secondId).toBe(firstId);
    expect(users).toHaveLength(1);
  });

  it("refreshes name and email but keeps role and trusted status", async () => {
    const t = convexTest(schema, modules);
    const userId = await createUser(t, {
      clerkId: ALICE.subject,
      name: "Old Name",
      email: "old@example.test",
      role: "admin",
      isTrustedLender: true,
    });

    await t.withIdentity(ALICE).mutation(api.users.syncCurrentUser, {});

    const user = await t.run((ctx) => ctx.db.get(userId));
    expect(user).toMatchObject({
      name: ALICE.name,
      email: ALICE.email,
      role: "admin",
      isTrustedLender: true,
    });
  });

  it("rejects unauthenticated callers", async () => {
    const t = convexTest(schema, modules);

    await expect(t.mutation(api.users.syncCurrentUser, {})).rejects.toThrow(/UNAUTHENTICATED/);
  });

  it("falls back to the email when the identity has no name", async () => {
    const t = convexTest(schema, modules);

    const userId = await t
      .withIdentity({ subject: ALICE.subject, email: ALICE.email })
      .mutation(api.users.syncCurrentUser, {});

    const user = await t.run((ctx) => ctx.db.get(userId));
    expect(user?.name).toBe(ALICE.email);
  });

  it("rejects an identity without an email", async () => {
    const t = convexTest(schema, modules);

    await expect(
      t
        .withIdentity({ subject: ALICE.subject, name: ALICE.name })
        .mutation(api.users.syncCurrentUser, {}),
    ).rejects.toThrow(/INVALID_IDENTITY/);
  });
});

describe("users.getCurrentUser", () => {
  it("returns the signed-in user without internal identifiers", async () => {
    const t = convexTest(schema, modules);
    const userId = await createUser(t, {
      clerkId: ALICE.subject,
      name: ALICE.name,
      email: ALICE.email,
    });

    const user = await t.withIdentity(ALICE).query(api.users.getCurrentUser, {});

    expect(user).toEqual({
      _id: userId,
      name: ALICE.name,
      email: ALICE.email,
      role: "user",
      isTrustedLender: false,
    });
  });

  it("returns null for signed-out visitors", async () => {
    const t = convexTest(schema, modules);

    const user = await t.query(api.users.getCurrentUser, {});

    expect(user).toBeNull();
  });

  it("never returns another user's profile", async () => {
    const t = convexTest(schema, modules);
    await createUser(t, { clerkId: ALICE.subject, name: ALICE.name, email: ALICE.email });

    const user = await t
      .withIdentity({ subject: "user_bob", name: "Bob", email: "bob@example.test" })
      .query(api.users.getCurrentUser, {});

    expect(user).toBeNull();
  });

  it("returns null when the signed-in user has not been synced yet", async () => {
    const t = convexTest(schema, modules);

    const user = await t.withIdentity(ALICE).query(api.users.getCurrentUser, {});

    expect(user).toBeNull();
  });
});

describe("users.setRole", () => {
  it("is not exposed to clients", () => {
    expectTypeOf(api.users).not.toHaveProperty("setRole");
    expectTypeOf(internal.users).toHaveProperty("setRole");
  });

  it("promotes an existing user to admin", async () => {
    const t = convexTest(schema, modules);
    const userId = await createUser(t, { clerkId: ALICE.subject });

    await t.mutation(internal.users.setRole, { clerkId: ALICE.subject, role: "admin" });

    const user = await t.run((ctx) => ctx.db.get(userId));
    expect(user?.role).toBe("admin");
  });

  it("rejects an unknown clerkId", async () => {
    const t = convexTest(schema, modules);

    await expect(
      t.mutation(internal.users.setRole, { clerkId: "user_missing", role: "admin" }),
    ).rejects.toThrow(/NOT_FOUND/);
  });
});
