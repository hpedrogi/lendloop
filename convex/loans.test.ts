/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  BORROWER_HISTORY_LIMIT,
  RETURN_COMMENT_MAX_LENGTH,
  RETURN_RATING_MAX,
  RETURN_RATING_MIN,
  type LoanStatus,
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

describe("loans.listBookedRanges", () => {
  const FROM = "2026-11-26";

  it("returns only the dates of approved loans that end on or after `from`", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);
    const loan = { toolId, borrowerId, lenderId: ownerId };
    await createLoan(t, { ...loan, startDate: "2026-12-10", endDate: "2026-12-12" });
    await createLoan(t, { ...loan, startDate: "2026-11-24", endDate: "2026-11-26" });
    await createLoan(t, { ...loan, startDate: "2026-11-10", endDate: "2026-11-15" });

    const ranges = await t
      .withIdentity(BORROWER)
      .query(api.loans.listBookedRanges, { toolId, from: FROM });

    expect(ranges).toEqual(
      expect.arrayContaining([
        { startDate: "2026-12-10", endDate: "2026-12-12" },
        { startDate: "2026-11-24", endDate: "2026-11-26" },
      ]),
    );
    expect(ranges).toHaveLength(2);
  });

  it("returns no borrower, lender or loan ids", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);
    await createLoan(t, { toolId, borrowerId, lenderId: ownerId, ...RANGE });

    const ranges = await t
      .withIdentity(BORROWER)
      .query(api.loans.listBookedRanges, { toolId, from: FROM });

    expect(ranges.map((range) => Object.keys(range).sort())).toEqual([["endDate", "startDate"]]);
  });

  it.each(["requested", "declined", "returned", "cancelled"] as const)(
    "ignores %s loans",
    async (status) => {
      const t = convexTest(schema, modules);
      const { ownerId, borrowerId, toolId } = await seed(t);
      await createLoan(t, { toolId, borrowerId, lenderId: ownerId, status, ...RANGE });

      const ranges = await t
        .withIdentity(BORROWER)
        .query(api.loans.listBookedRanges, { toolId, from: FROM });

      expect(ranges).toEqual([]);
    },
  );

  it("rejects unauthenticated callers", async () => {
    const t = convexTest(schema, modules);
    const { toolId } = await seed(t);

    await expect(t.query(api.loans.listBookedRanges, { toolId, from: FROM })).rejects.toThrow(
      /UNAUTHENTICATED/,
    );
  });

  it("rejects a malformed `from` date", async () => {
    const t = convexTest(schema, modules);
    const { toolId } = await seed(t);

    await expect(
      t.withIdentity(BORROWER).query(api.loans.listBookedRanges, { toolId, from: "2026-11-1" }),
    ).rejects.toThrow(/INVALID_INPUT/);
  });

  it("rejects inactive tools as not found", async () => {
    const t = convexTest(schema, modules);
    const { toolId } = await seed(t, { isActive: false });

    await expect(
      t.withIdentity(BORROWER).query(api.loans.listBookedRanges, { toolId, from: FROM }),
    ).rejects.toThrow(/NOT_FOUND/);
  });
});

describe("loans.listMyRequests", () => {
  it("returns only the caller's pending and approved loans, newest first", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t, {
      name: "Cordless drill",
      category: "power_tools",
    });
    const otherBorrowerId = await createUser(t);
    const parties = { toolId, borrowerId, lenderId: ownerId };
    const approvedId = await createLoan(t, { ...parties, status: "approved", approvedAt: 1234 });
    // Finished or refused requests are not something the borrower acts on here.
    await createLoan(t, { ...parties, status: "returned" });
    await createLoan(t, { ...parties, status: "declined" });
    await createLoan(t, { ...parties, status: "cancelled" });
    await createLoan(t, { toolId, borrowerId: otherBorrowerId, lenderId: ownerId });
    const newestId = await createLoan(t, { ...parties, status: "requested", ...RANGE });

    const newest = await t.run((ctx) => ctx.db.get("loans", newestId));

    const requests = await t.withIdentity(BORROWER).query(api.loans.listMyRequests, {});

    expect(requests.map((request) => request._id)).toEqual([newestId, approvedId]);
    expect(requests[0]).toEqual({
      _id: newestId,
      requestedAt: newest?._creationTime,
      approvedAt: null,
      startDate: RANGE.startDate,
      endDate: RANGE.endDate,
      status: "requested",
      toolName: "Cordless drill",
      toolCategory: "power_tools",
      toolImageUrl: null,
      isLenderTrusted: false,
    });
    expect(requests[1]).toMatchObject({ status: "approved", approvedAt: 1234 });
  });

  it("shows the cover photo of the requested tool", async () => {
    const t = convexTest(schema, modules);
    const cover = await storeImage(t, { content: "cover" });
    const { ownerId, borrowerId, toolId } = await seed(t, {
      imageIds: [cover, await storeImage(t, { content: "side" })],
    });
    await createLoan(t, { toolId, borrowerId, lenderId: ownerId, status: "requested" });
    const coverUrl = await t.run((ctx) => ctx.storage.getUrl(cover));

    const [request] = await t.withIdentity(BORROWER).query(api.loans.listMyRequests, {});

    expect(request.toolImageUrl).toBe(coverUrl);
  });

  it("flags requests whose lender is a Trusted Lender", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);
    await t.run((ctx) => ctx.db.patch("users", ownerId, { isTrustedLender: true }));
    await createLoan(t, { toolId, borrowerId, lenderId: ownerId });

    const [request] = await t.withIdentity(BORROWER).query(api.loans.listMyRequests, {});

    expect(request.isLenderTrusted).toBe(true);
  });

  it("never exposes lender or borrower ids", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);
    await createLoan(t, { toolId, borrowerId, lenderId: ownerId });

    const [request] = await t.withIdentity(BORROWER).query(api.loans.listMyRequests, {});

    expect(Object.keys(request).sort()).toEqual(
      [
        "_id",
        "approvedAt",
        "endDate",
        "isLenderTrusted",
        "requestedAt",
        "startDate",
        "status",
        "toolCategory",
        "toolImageUrl",
        "toolName",
      ].sort(),
    );
  });

  it("returns an empty list to a user who never requested anything", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);
    await createLoan(t, { toolId, borrowerId, lenderId: ownerId });

    const requests = await t.withIdentity(OWNER).query(api.loans.listMyRequests, {});

    expect(requests).toEqual([]);
  });

  it("keeps a request whose tool was deleted, without a tool name", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);
    await createLoan(t, { toolId, borrowerId, lenderId: ownerId });
    await t.run((ctx) => ctx.db.delete("tools", toolId));

    const [request] = await t.withIdentity(BORROWER).query(api.loans.listMyRequests, {});

    expect(request.toolName).toBeNull();
    expect(request.toolCategory).toBeNull();
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);
    await seed(t);

    await expect(t.query(api.loans.listMyRequests, {})).rejects.toThrow(/UNAUTHENTICATED/);
  });
});

const STRANGER = { subject: "user_stranger" };

async function seedLoan(t: ReturnType<typeof convexTest>, overrides: { status?: LoanStatus } = {}) {
  const { ownerId, borrowerId, toolId } = await seed(t);
  await createUser(t, { clerkId: STRANGER.subject });
  const loanId = await createLoan(t, {
    toolId,
    borrowerId,
    lenderId: ownerId,
    status: "requested",
    ...RANGE,
    ...overrides,
  });
  return { ownerId, borrowerId, toolId, loanId };
}

async function getLoan(t: ReturnType<typeof convexTest>, loanId: Id<"loans">) {
  return t.run((ctx) => ctx.db.get("loans", loanId));
}

describe("loans.listIncomingRequests", () => {
  it("returns loans on the caller's tools, newest first, with the borrower's name only", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t, {
      name: "Cordless drill",
      category: "power_tools",
    });
    await t.run((ctx) => ctx.db.patch("users", borrowerId, { name: "Ana Borrower" }));
    await createLoan(t, { toolId, borrowerId, lenderId: ownerId, status: "returned" });
    const newestId = await createLoan(t, {
      toolId,
      borrowerId,
      lenderId: ownerId,
      status: "requested",
      ...RANGE,
    });

    const newest = await t.run((ctx) => ctx.db.get("loans", newestId));

    const incoming = await t.withIdentity(OWNER).query(api.loans.listIncomingRequests, {});

    expect(incoming).toHaveLength(2);
    expect(incoming[0]).toEqual({
      _id: newestId,
      requestedAt: newest?._creationTime,
      startDate: RANGE.startDate,
      endDate: RANGE.endDate,
      status: "requested",
      toolName: "Cordless drill",
      toolCategory: "power_tools",
      toolImageUrl: null,
      borrowerName: "Ana Borrower",
      isBorrowerTrusted: false,
      activity: [],
    });
    expect(incoming[1].status).toBe("returned");
  });

  it("shows the cover photo of the requested tool", async () => {
    const t = convexTest(schema, modules);
    const cover = await storeImage(t, { content: "cover" });
    const { ownerId, borrowerId, toolId } = await seed(t, {
      imageIds: [cover, await storeImage(t, { content: "side" })],
    });
    await createLoan(t, { toolId, borrowerId, lenderId: ownerId });

    const [request] = await t.withIdentity(OWNER).query(api.loans.listIncomingRequests, {});

    expect(request.toolImageUrl).toBe(await t.run((ctx) => ctx.storage.getUrl(cover)));
  });

  it("shows the lender the automation activity on each request", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);
    await createAutomationEvent(t, {
      loanId,
      idempotencyKey: `request_notification:${loanId}:requested`,
    });

    const [request] = await t.withIdentity(OWNER).query(api.loans.listIncomingRequests, {});

    expect(request.activity).toEqual([
      {
        type: "request_notification",
        status: "sent",
        notifiedStatus: "requested",
        at: expect.any(Number),
      },
    ]);
  });

  it("flags requests made by a Trusted Lender", async () => {
    const t = convexTest(schema, modules);
    const { borrowerId } = await seedLoan(t);
    await t.run((ctx) => ctx.db.patch("users", borrowerId, { isTrustedLender: true }));

    const [request] = await t.withIdentity(OWNER).query(api.loans.listIncomingRequests, {});

    expect(request.isBorrowerTrusted).toBe(true);
  });

  it("does not flag a request just because the lender is trusted", async () => {
    const t = convexTest(schema, modules);
    const { ownerId } = await seedLoan(t);
    await t.run((ctx) => ctx.db.patch("users", ownerId, { isTrustedLender: true }));

    const [request] = await t.withIdentity(OWNER).query(api.loans.listIncomingRequests, {});

    expect(request.isBorrowerTrusted).toBe(false);
  });

  it("never returns loans on other people's tools", async () => {
    const t = convexTest(schema, modules);
    await seedLoan(t);

    const incoming = await t.withIdentity(BORROWER).query(api.loans.listIncomingRequests, {});

    expect(incoming).toEqual([]);
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);

    await expect(t.query(api.loans.listIncomingRequests, {})).rejects.toThrow(/UNAUTHENTICATED/);
  });
});

describe("loans.listMyLentItems", () => {
  const TODAY = "2026-12-11";

  it("returns the caller's approved loans with the tool, borrower and dates", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t, {
      name: "Wheelbarrow",
      category: "garden",
    });
    await t.run((ctx) => ctx.db.patch("users", borrowerId, { name: "Sam Borrower" }));
    const loanId = await createLoan(t, { toolId, borrowerId, lenderId: ownerId, ...RANGE });

    const items = await t.withIdentity(OWNER).query(api.loans.listMyLentItems, { today: TODAY });

    expect(items).toHaveLength(1);
    expect(Object.keys(items[0]).sort()).toEqual(
      [
        "_id",
        "borrowerName",
        "endDate",
        "lifecycle",
        "startDate",
        "toolCategory",
        "toolImageUrl",
        "toolName",
      ].sort(),
    );
    expect(items[0]).toMatchObject({
      _id: loanId,
      toolName: "Wheelbarrow",
      toolImageUrl: null,
      toolCategory: "garden",
      borrowerName: "Sam Borrower",
      ...RANGE,
    });
  });

  it("shows the cover photo of each lent tool", async () => {
    const t = convexTest(schema, modules);
    const cover = await storeImage(t, { content: "cover" });
    const { ownerId, borrowerId, toolId } = await seed(t, {
      imageIds: [cover, await storeImage(t, { content: "side" })],
    });
    await createLoan(t, { toolId, borrowerId, lenderId: ownerId, ...RANGE });

    const [item] = await t.withIdentity(OWNER).query(api.loans.listMyLentItems, { today: TODAY });

    expect(item.toolImageUrl).toBe(await t.run((ctx) => ctx.storage.getUrl(cover)));
  });

  it("builds the lifecycle from the recorded automation events", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t, { status: "approved" });
    await createAutomationEvent(t, {
      loanId,
      idempotencyKey: `request_notification:${loanId}:requested`,
    });
    await createAutomationEvent(t, {
      loanId,
      status: "failed",
      idempotencyKey: `request_notification:${loanId}:approved`,
    });
    await createAutomationEvent(t, {
      loanId,
      type: "loan_started_reminder",
      idempotencyKey: `loan_started_reminder:${loanId}:${RANGE.startDate}`,
    });
    await createAutomationEvent(t, {
      loanId,
      type: "due_soon_reminder",
      idempotencyKey: `due_soon_reminder:${loanId}:2026-12-11`,
    });

    const [item] = await t
      .withIdentity(OWNER)
      .query(api.loans.listMyLentItems, { today: "2026-12-12" });

    expect(item.lifecycle.map(({ step, status }) => ({ step, status }))).toEqual([
      { step: "request_received", status: "sent" },
      { step: "request_approved", status: "failed" },
      { step: "loan_started", status: "sent" },
      { step: "due_soon_reminder", status: "sent" },
      { step: "overdue_reminder", status: "pending" },
    ]);
    expect(item.lifecycle[4].scheduledFor).toBe("2026-12-14");
  });

  it("shows the latest overdue reminder when several were sent", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t, { status: "approved" });
    await createAutomationEvent(t, {
      loanId,
      type: "overdue_reminder",
      idempotencyKey: `overdue_reminder:${loanId}:2026-12-14`,
    });
    await createAutomationEvent(t, {
      loanId,
      type: "overdue_reminder",
      idempotencyKey: `overdue_reminder:${loanId}:2026-12-16`,
    });

    const [item] = await t
      .withIdentity(OWNER)
      .query(api.loans.listMyLentItems, { today: "2026-12-17" });

    expect(item.lifecycle[4]).toMatchObject({ status: "sent", scheduledFor: "2026-12-18" });
  });

  it.each(["requested", "declined", "returned", "cancelled"] as const)(
    "leaves out %s loans",
    async (status) => {
      const t = convexTest(schema, modules);
      await seedLoan(t, { status });

      const items = await t.withIdentity(OWNER).query(api.loans.listMyLentItems, { today: TODAY });

      expect(items).toEqual([]);
    },
  );

  it("never returns loans on other people's tools", async () => {
    const t = convexTest(schema, modules);
    await seedLoan(t, { status: "approved" });

    const items = await t.withIdentity(BORROWER).query(api.loans.listMyLentItems, { today: TODAY });

    expect(items).toEqual([]);
  });

  it("rejects a malformed date", async () => {
    const t = convexTest(schema, modules);
    await seedLoan(t, { status: "approved" });

    await expect(
      t.withIdentity(OWNER).query(api.loans.listMyLentItems, { today: "tomorrow" }),
    ).rejects.toThrow(/INVALID_INPUT/);
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);

    await expect(t.query(api.loans.listMyLentItems, { today: TODAY })).rejects.toThrow(
      /UNAUTHENTICATED/,
    );
  });
});

describe("loans.getBorrowerProfile", () => {
  it("returns the borrower's public profile and minimized recent loans with any lender", async () => {
    const t = convexTest(schema, modules);
    const { borrowerId, loanId } = await seedLoan(t);
    await t.run((ctx) =>
      ctx.db.patch("users", borrowerId, { name: "Ana Borrower", isTrustedLender: true }),
    );
    const otherLenderId = await createUser(t);
    const tentId = await createTool(t, {
      ownerId: otherLenderId,
      name: "Secret tent",
      category: "camping",
    });
    await createLoan(t, {
      toolId: tentId,
      borrowerId,
      lenderId: otherLenderId,
      status: "returned",
      startDate: "2026-12-01",
      endDate: "2026-12-03",
      returnRating: 5,
      returnComment: "Spotless.",
    });
    const borrower = await t.run((ctx) => ctx.db.get("users", borrowerId));

    const profile = await t.withIdentity(OWNER).query(api.loans.getBorrowerProfile, { loanId });

    expect(profile).toEqual({
      name: "Ana Borrower",
      memberSince: borrower?._creationTime,
      isTrustedLender: true,
      recentLoans: [
        {
          toolCategory: "camping",
          startDate: "2026-12-01",
          endDate: "2026-12-03",
          status: "returned",
          rating: 5,
          comment: "Spotless.",
        },
        {
          toolCategory: "other",
          startDate: RANGE.startDate,
          endDate: RANGE.endDate,
          status: "requested",
          rating: null,
          comment: null,
        },
      ],
    });
  });

  it("never exposes the borrower's email, other tools' names or other lenders", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);

    const profile = await t.withIdentity(OWNER).query(api.loans.getBorrowerProfile, { loanId });

    expect(Object.keys(profile).sort()).toEqual(
      ["isTrustedLender", "memberSince", "name", "recentLoans"].sort(),
    );
    expect(Object.keys(profile.recentLoans[0]).sort()).toEqual(
      ["comment", "endDate", "rating", "startDate", "status", "toolCategory"].sort(),
    );
  });

  it(`returns at most ${BORROWER_HISTORY_LIMIT} recent loans`, async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId, loanId } = await seedLoan(t);
    for (let index = 0; index < BORROWER_HISTORY_LIMIT; index++) {
      await createLoan(t, { toolId, borrowerId, lenderId: ownerId, status: "returned" });
    }

    const profile = await t.withIdentity(OWNER).query(api.loans.getBorrowerProfile, { loanId });

    expect(profile.recentLoans).toHaveLength(BORROWER_HISTORY_LIMIT);
  });

  it("keeps loans whose tool was deleted, without a category", async () => {
    const t = convexTest(schema, modules);
    const { toolId, loanId } = await seedLoan(t);
    await t.run((ctx) => ctx.db.delete("tools", toolId));

    const profile = await t.withIdentity(OWNER).query(api.loans.getBorrowerProfile, { loanId });

    expect(profile.recentLoans[0].toolCategory).toBeNull();
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);

    await expect(t.query(api.loans.getBorrowerProfile, { loanId })).rejects.toThrow(
      /UNAUTHENTICATED/,
    );
  });

  it.each([
    { who: "the borrower", identity: BORROWER },
    { who: "a stranger", identity: STRANGER },
  ])("forbids $who, who is not the lender of the loan", async ({ identity }) => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);

    await expect(
      t.withIdentity(identity).query(api.loans.getBorrowerProfile, { loanId }),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it("reports a missing loan as not found", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);
    await t.run((ctx) => ctx.db.delete("loans", loanId));

    await expect(
      t.withIdentity(OWNER).query(api.loans.getBorrowerProfile, { loanId }),
    ).rejects.toThrow(/NOT_FOUND/);
  });

  it("reports a deleted borrower as not found", async () => {
    const t = convexTest(schema, modules);
    const { borrowerId, loanId } = await seedLoan(t);
    await t.run((ctx) => ctx.db.delete("users", borrowerId));

    await expect(
      t.withIdentity(OWNER).query(api.loans.getBorrowerProfile, { loanId }),
    ).rejects.toThrow(/NOT_FOUND/);
  });
});

describe("loans.approveLoan", () => {
  it("approves a pending request on the caller's tool", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);

    await t.withIdentity(OWNER).mutation(api.loans.approveLoan, { loanId });

    expect((await getLoan(t, loanId))?.status).toBe("approved");
  });

  it("records when the request was approved", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);

    await t.withIdentity(OWNER).mutation(api.loans.approveLoan, { loanId });

    // convex-test ticks the fake clock while running the mutation.
    const approvedAt = (await getLoan(t, loanId))?.approvedAt ?? 0;
    expect(approvedAt - Date.parse("2026-12-01T10:00:00Z")).toBeLessThan(1000);
    expect(approvedAt).toBeGreaterThanOrEqual(Date.parse("2026-12-01T10:00:00Z"));
    vi.useRealTimers();
  });

  it("leaves the approval time unset when the lender declines", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);

    await t.withIdentity(OWNER).mutation(api.loans.declineLoan, { loanId });

    expect((await getLoan(t, loanId))?.approvedAt).toBeUndefined();
  });

  it("rejects dates that overlap a loan approved in the meantime", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, toolId, loanId } = await seedLoan(t);
    const otherBorrowerId = await createUser(t);
    await createLoan(t, {
      toolId,
      borrowerId: otherBorrowerId,
      lenderId: ownerId,
      status: "approved",
      startDate: RANGE.endDate,
      endDate: "2026-12-14",
    });

    await expect(t.withIdentity(OWNER).mutation(api.loans.approveLoan, { loanId })).rejects.toThrow(
      /DATE_CONFLICT/,
    );
    expect((await getLoan(t, loanId))?.status).toBe("requested");
  });

  it("rejects the borrower approving their own request", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);

    await expect(
      t.withIdentity(BORROWER).mutation(api.loans.approveLoan, { loanId }),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it("rejects a caller unrelated to the loan", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);

    await expect(
      t.withIdentity(STRANGER).mutation(api.loans.approveLoan, { loanId }),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it("rejects a request that is no longer pending", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t, { status: "declined" });

    await expect(t.withIdentity(OWNER).mutation(api.loans.approveLoan, { loanId })).rejects.toThrow(
      /INVALID_TRANSITION/,
    );
  });

  it("reports a request on a removed listing as missing", async () => {
    const t = convexTest(schema, modules);
    const { toolId, loanId } = await seedLoan(t);
    await t.run((ctx) => ctx.db.patch("tools", toolId, { isActive: false }));

    await expect(t.withIdentity(OWNER).mutation(api.loans.approveLoan, { loanId })).rejects.toThrow(
      /NOT_FOUND/,
    );
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);

    await expect(t.mutation(api.loans.approveLoan, { loanId })).rejects.toThrow(/UNAUTHENTICATED/);
  });
});

describe("loans.declineLoan", () => {
  it("declines a pending request on the caller's tool", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);

    await t.withIdentity(OWNER).mutation(api.loans.declineLoan, { loanId });

    expect((await getLoan(t, loanId))?.status).toBe("declined");
  });

  it("rejects the borrower declining on the owner's behalf", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);

    await expect(
      t.withIdentity(BORROWER).mutation(api.loans.declineLoan, { loanId }),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it("rejects a loan that was already approved", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t, { status: "approved" });

    await expect(t.withIdentity(OWNER).mutation(api.loans.declineLoan, { loanId })).rejects.toThrow(
      /INVALID_TRANSITION/,
    );
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);

    await expect(t.mutation(api.loans.declineLoan, { loanId })).rejects.toThrow(/UNAUTHENTICATED/);
  });
});

describe("loans.markLoanReturned", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T10:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("marks an approved loan as returned and records when, the rating and the comment", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t, { status: "approved" });

    await t.withIdentity(OWNER).mutation(api.loans.markLoanReturned, {
      loanId,
      rating: 4,
      comment: "  Came back clean, one day late.  ",
    });

    const loan = await getLoan(t, loanId);
    expect(loan?.status).toBe("returned");
    // The test backend ticks the fake clock while running the mutation.
    expect(loan?.returnedAt).toBeCloseTo(new Date("2026-12-13T10:00:00Z").getTime(), -2);
    expect(loan?.returnRating).toBe(4);
    expect(loan?.returnComment).toBe("Came back clean, one day late.");
  });

  it.each([
    { label: "omitted", comment: undefined },
    { label: "blank", comment: "   " },
  ])("stores no comment when it is $label", async ({ comment }) => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t, { status: "approved" });

    await t
      .withIdentity(OWNER)
      .mutation(api.loans.markLoanReturned, { loanId, rating: RETURN_RATING_MAX, comment });

    const loan = await getLoan(t, loanId);
    expect(loan?.returnRating).toBe(RETURN_RATING_MAX);
    expect(loan?.returnComment).toBeUndefined();
  });

  it.each([
    { label: "a rating below the scale", rating: RETURN_RATING_MIN - 1, comment: undefined },
    { label: "a rating above the scale", rating: RETURN_RATING_MAX + 1, comment: undefined },
    { label: "a fractional rating", rating: 3.5, comment: undefined },
    {
      label: "a comment that is too long",
      rating: 3,
      comment: "x".repeat(RETURN_COMMENT_MAX_LENGTH + 1),
    },
  ])("rejects $label and leaves the loan approved", async ({ rating, comment }) => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t, { status: "approved" });

    await expect(
      t.withIdentity(OWNER).mutation(api.loans.markLoanReturned, { loanId, rating, comment }),
    ).rejects.toThrow(/INVALID_INPUT/);
    expect((await getLoan(t, loanId))?.status).toBe("approved");
  });

  it("rejects the borrower marking the loan as returned", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t, { status: "approved" });

    await expect(
      t.withIdentity(BORROWER).mutation(api.loans.markLoanReturned, { loanId, rating: 5 }),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it("rejects a loan that was never approved", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t);

    await expect(
      t.withIdentity(OWNER).mutation(api.loans.markLoanReturned, { loanId, rating: 5 }),
    ).rejects.toThrow(/INVALID_TRANSITION/);
  });

  it("reports a loan that does not exist as missing", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t, { status: "approved" });
    await t.run((ctx) => ctx.db.delete("loans", loanId));

    await expect(
      t.withIdentity(OWNER).mutation(api.loans.markLoanReturned, { loanId, rating: 5 }),
    ).rejects.toThrow(/NOT_FOUND/);
  });

  it("rejects an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seedLoan(t, { status: "approved" });

    await expect(t.mutation(api.loans.markLoanReturned, { loanId, rating: 5 })).rejects.toThrow(
      /UNAUTHENTICATED/,
    );
  });
});
