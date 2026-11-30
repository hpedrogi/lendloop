/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { createLoan, createTool, createUser } from "./test.factories";

const modules = import.meta.glob("./**/*.ts");

const OWNER = { subject: "user_owner" };
const BORROWER = { subject: "user_borrower" };
const RANGE = { startDate: "2026-12-10", endDate: "2026-12-12" };

async function seed(t: ReturnType<typeof convexTest>, toolOverrides = {}) {
  const ownerId = await createUser(t, { clerkId: OWNER.subject });
  const borrowerId = await createUser(t, { clerkId: BORROWER.subject });
  const toolId = await createTool(t, { ownerId, ...toolOverrides });
  return { ownerId, borrowerId, toolId };
}

describe("loans.requestLoan", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-26T15:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("creates a requested loan with the tool owner as lender", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);

    const loanId = await t
      .withIdentity(BORROWER)
      .mutation(api.loans.requestLoan, { toolId, ...RANGE });

    const loan = await t.run((ctx) => ctx.db.get("loans", loanId));
    expect(loan).toMatchObject({
      toolId,
      borrowerId,
      lenderId: ownerId,
      ...RANGE,
      status: "requested",
    });
  });

  it("rejects unauthenticated callers", async () => {
    const t = convexTest(schema, modules);
    const { toolId } = await seed(t);

    await expect(t.mutation(api.loans.requestLoan, { toolId, ...RANGE })).rejects.toThrow(
      /UNAUTHENTICATED/,
    );
  });

  it("rejects borrowing your own tool", async () => {
    const t = convexTest(schema, modules);
    const { toolId } = await seed(t);

    await expect(
      t.withIdentity(OWNER).mutation(api.loans.requestLoan, { toolId, ...RANGE }),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it("rejects inactive tools as not found", async () => {
    const t = convexTest(schema, modules);
    const { toolId } = await seed(t, { isActive: false });

    await expect(
      t.withIdentity(BORROWER).mutation(api.loans.requestLoan, { toolId, ...RANGE }),
    ).rejects.toThrow(/NOT_FOUND/);
  });

  it.each([
    { label: "a malformed date", startDate: "2026-12-1", endDate: "2026-12-12" },
    { label: "an end before the start", startDate: "2026-12-12", endDate: "2026-12-10" },
    { label: "a start in the past", startDate: "2026-11-20", endDate: "2026-11-28" },
  ])("rejects $label", async ({ startDate, endDate }) => {
    const t = convexTest(schema, modules);
    const { toolId } = await seed(t);

    await expect(
      t.withIdentity(BORROWER).mutation(api.loans.requestLoan, { toolId, startDate, endDate }),
    ).rejects.toThrow(/INVALID_INPUT/);
  });

  it("rejects a range that overlaps an approved loan", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, toolId } = await seed(t);
    const otherBorrowerId = await createUser(t);
    await createLoan(t, {
      toolId,
      borrowerId: otherBorrowerId,
      lenderId: ownerId,
      startDate: "2026-12-12",
      endDate: "2026-12-14",
    });

    await expect(
      t.withIdentity(BORROWER).mutation(api.loans.requestLoan, { toolId, ...RANGE }),
    ).rejects.toThrow(/DATE_CONFLICT/);
  });

  it("allows a range that only overlaps pending requests", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, toolId } = await seed(t);
    const otherBorrowerId = await createUser(t);
    await createLoan(t, {
      toolId,
      borrowerId: otherBorrowerId,
      lenderId: ownerId,
      status: "requested",
      ...RANGE,
    });

    const loanId = await t
      .withIdentity(BORROWER)
      .mutation(api.loans.requestLoan, { toolId, ...RANGE });

    expect(loanId).toBeDefined();
  });
});
