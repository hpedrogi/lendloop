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

// Stores a stand-in photo. Distinct content keeps URLs distinct, since the
// test backend derives them from the file hash.
export async function storeImage(
  t: TestBackend,
  {
    type = "image/jpeg",
    size,
    content = crypto.randomUUID(),
  }: {
    type?: string;
    size?: number;
    content?: string;
  } = {},
): Promise<Id<"_storage">> {
  const body = size === undefined ? content : new Uint8Array(size);
  return t.run((ctx) => ctx.storage.store(new Blob([body], { type })));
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
      imageIds: [],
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

export async function createAutomationEvent(
  t: TestBackend,
  overrides: Partial<Omit<Doc<"automationEvents">, "_id" | "_creationTime">> & {
    loanId: Id<"loans">;
  },
): Promise<Id<"automationEvents">> {
  const type = overrides.type ?? "request_notification";
  return t.run((ctx) =>
    ctx.db.insert("automationEvents", {
      type,
      status: "sent",
      idempotencyKey: `${type}:${overrides.loanId}:${crypto.randomUUID()}`,
      ...overrides,
    }),
  );
}

export async function createNotification(
  t: TestBackend,
  overrides: Partial<Omit<Doc<"notifications">, "_id" | "_creationTime">> & {
    recipientId: Id<"users">;
    loanId: Id<"loans">;
  },
): Promise<Id<"notifications">> {
  return t.run((ctx) => ctx.db.insert("notifications", { type: "request_received", ...overrides }));
}
