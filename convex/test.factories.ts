import type { TestConvex } from "convex-test";
import type { Doc, Id } from "./_generated/dataModel";
import type schema from "./schema";

type TestBackend = TestConvex<typeof schema>;

export async function createUser(
  t: TestBackend,
  overrides: Partial<Omit<Doc<"users">, "_id" | "_creationTime">> = {},
): Promise<Id<"users">> {
  const clerkId = overrides.clerkId ?? `user_${crypto.randomUUID()}`;
  return t.run((ctx) =>
    ctx.db.insert("users", {
      clerkId,
      name: "Test User",
      email: `${clerkId}@example.test`,
      role: "user",
      isTrustedLender: false,
      ...overrides,
    }),
  );
}

export async function createTool(
  t: TestBackend,
  overrides: Partial<Omit<Doc<"tools">, "_id" | "_creationTime">> & {
    ownerId: Id<"users">;
  },
): Promise<Id<"tools">> {
  return t.run((ctx) =>
    ctx.db.insert("tools", {
      name: "Test tool",
      category: "other",
      condition: "good",
      description: "A tool used in tests.",
      isActive: true,
      ...overrides,
    }),
  );
}

export async function createLoan(
  t: TestBackend,
  overrides: Partial<Omit<Doc<"loans">, "_id" | "_creationTime">> & {
    toolId: Id<"tools">;
    borrowerId: Id<"users">;
    lenderId: Id<"users">;
  },
): Promise<Id<"loans">> {
  return t.run((ctx) =>
    ctx.db.insert("loans", {
      startDate: "2026-12-10",
      endDate: "2026-12-12",
      status: "approved",
      ...overrides,
    }),
  );
}
