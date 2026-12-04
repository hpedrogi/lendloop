/// <reference types="vite/client" />
import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { NOTIFICATIONS_LIMIT, UNREAD_NOTIFICATIONS_CAP } from "./lib/constants";
import schema from "./schema";
import { createLoan, createNotification, createTool, createUser } from "./test.factories";

const modules = import.meta.glob("./**/*.ts");

const OWNER = { subject: "user_owner" };
const BORROWER = { subject: "user_borrower" };
const STRANGER = { subject: "user_stranger" };
const RANGE = { startDate: "2026-12-10", endDate: "2026-12-12" };

async function seed(t: ReturnType<typeof convexTest>) {
  const ownerId = await createUser(t, { clerkId: OWNER.subject });
  const borrowerId = await createUser(t, { clerkId: BORROWER.subject });
  const strangerId = await createUser(t, { clerkId: STRANGER.subject });
  const toolId = await createTool(t, { ownerId, name: "Cordless drill" });
  return { ownerId, borrowerId, strangerId, toolId };
}

async function listNotificationsOf(t: TestConvex<typeof schema>, userId: Id<"users">) {
  return t.run((ctx) =>
    ctx.db
      .query("notifications")
      .withIndex("by_recipientId", (q) => q.eq("recipientId", userId))
      .collect(),
  );
}

describe("notifications are created on every loan status change", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-26T15:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("tells the lender about a new request", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);

    const loanId = await t
      .withIdentity(BORROWER)
      .mutation(api.loans.requestLoan, { toolId, ...RANGE });

    const [notification, ...rest] = await listNotificationsOf(t, ownerId);
    expect(rest).toHaveLength(0);
    expect(notification).toMatchObject({ loanId, type: "request_received" });
    expect(notification.readAt).toBeUndefined();
    expect(await listNotificationsOf(t, borrowerId)).toHaveLength(0);
  });

  it.each([
    ["approveLoan", "request_approved"],
    ["declineLoan", "request_declined"],
  ] as const)("tells the borrower when the lender calls %s", async (mutation, type) => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);
    const loanId = await createLoan(t, {
      toolId,
      borrowerId,
      lenderId: ownerId,
      status: "requested",
    });

    await t.withIdentity(OWNER).mutation(api.loans[mutation], { loanId });

    const notifications = await listNotificationsOf(t, borrowerId);
    expect(notifications).toEqual([expect.objectContaining({ loanId, type })]);
    expect(await listNotificationsOf(t, ownerId)).toHaveLength(0);
  });

  it("tells the borrower when the loan is marked returned", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);
    const loanId = await createLoan(t, { toolId, borrowerId, lenderId: ownerId });

    await t.withIdentity(OWNER).mutation(api.loans.markLoanReturned, { loanId, rating: 5 });

    expect(await listNotificationsOf(t, borrowerId)).toEqual([
      expect.objectContaining({ loanId, type: "loan_returned" }),
    ]);
  });

  it("tells the borrower when a removed listing cancels their request", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);
    const loanId = await createLoan(t, {
      toolId,
      borrowerId,
      lenderId: ownerId,
      status: "requested",
    });

    await t.withIdentity(OWNER).mutation(api.tools.removeTool, { toolId });

    expect(await listNotificationsOf(t, borrowerId)).toEqual([
      expect.objectContaining({ loanId, type: "request_cancelled" }),
    ]);
  });

  it("creates nothing when the status change is rejected", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);
    const loanId = await createLoan(t, { toolId, borrowerId, lenderId: ownerId });

    await expect(t.withIdentity(OWNER).mutation(api.loans.declineLoan, { loanId })).rejects.toThrow(
      /INVALID_TRANSITION/,
    );

    expect(await listNotificationsOf(t, borrowerId)).toHaveLength(0);
  });
});

describe("notifications.listMyNotifications", () => {
  it("returns the caller's notifications newest first with the tool name", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);
    const loanId = await createLoan(t, { toolId, borrowerId, lenderId: ownerId });
    await createNotification(t, { recipientId: borrowerId, loanId, type: "request_approved" });
    await createNotification(t, {
      recipientId: borrowerId,
      loanId,
      type: "loan_returned",
      readAt: Date.now(),
    });

    const result = await t.withIdentity(BORROWER).query(api.notifications.listMyNotifications, {});

    expect(result.unreadCount).toBe(1);
    expect(result.hasMoreUnread).toBe(false);
    expect(result.notifications).toEqual([
      expect.objectContaining({ type: "loan_returned", toolName: "Cordless drill", isRead: true }),
      expect.objectContaining({
        type: "request_approved",
        toolName: "Cordless drill",
        isRead: false,
      }),
    ]);
    expect(Object.keys(result.notifications[0]).sort()).toEqual(
      ["_id", "createdAt", "isRead", "toolName", "type"].sort(),
    );
  });

  it("never shows another user's notifications", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);
    const loanId = await createLoan(t, { toolId, borrowerId, lenderId: ownerId });
    await createNotification(t, { recipientId: borrowerId, loanId });

    const result = await t.withIdentity(STRANGER).query(api.notifications.listMyNotifications, {});

    expect(result).toEqual({ notifications: [], unreadCount: 0, hasMoreUnread: false });
  });

  it("caps the list and the unread count", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);
    const loanId = await createLoan(t, { toolId, borrowerId, lenderId: ownerId });
    const total = Math.max(NOTIFICATIONS_LIMIT, UNREAD_NOTIFICATIONS_CAP) + 2;
    for (let index = 0; index < total; index++) {
      await createNotification(t, { recipientId: borrowerId, loanId });
    }

    const result = await t.withIdentity(BORROWER).query(api.notifications.listMyNotifications, {});

    expect(result.notifications).toHaveLength(NOTIFICATIONS_LIMIT);
    expect(result.unreadCount).toBe(UNREAD_NOTIFICATIONS_CAP);
    expect(result.hasMoreUnread).toBe(true);
  });

  it("rejects unauthenticated callers", async () => {
    const t = convexTest(schema, modules);

    await expect(t.query(api.notifications.listMyNotifications, {})).rejects.toThrow(
      /UNAUTHENTICATED/,
    );
  });
});

describe("notifications.markNotificationRead", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-26T15:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("marks the caller's notification as read", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);
    const loanId = await createLoan(t, { toolId, borrowerId, lenderId: ownerId });
    const notificationId = await createNotification(t, { recipientId: ownerId, loanId });

    await t
      .withIdentity(OWNER)
      .mutation(api.notifications.markNotificationRead, { notificationId });

    const notification = await t.run((ctx) => ctx.db.get("notifications", notificationId));
    expect(notification?.readAt).toBeGreaterThanOrEqual(Date.now());
  });

  it("keeps the first read time when called again", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);
    const loanId = await createLoan(t, { toolId, borrowerId, lenderId: ownerId });
    const readAt = Date.now() - 60_000;
    const notificationId = await createNotification(t, { recipientId: ownerId, loanId, readAt });

    await t
      .withIdentity(OWNER)
      .mutation(api.notifications.markNotificationRead, { notificationId });

    const notification = await t.run((ctx) => ctx.db.get("notifications", notificationId));
    expect(notification?.readAt).toBe(readAt);
  });

  it("reports another user's notification as not found and leaves it unread", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);
    const loanId = await createLoan(t, { toolId, borrowerId, lenderId: ownerId });
    const notificationId = await createNotification(t, { recipientId: ownerId, loanId });

    await expect(
      t.withIdentity(STRANGER).mutation(api.notifications.markNotificationRead, { notificationId }),
    ).rejects.toThrow(/NOT_FOUND/);

    const notification = await t.run((ctx) => ctx.db.get("notifications", notificationId));
    expect(notification?.readAt).toBeUndefined();
  });

  it("rejects unauthenticated callers", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);
    const loanId = await createLoan(t, { toolId, borrowerId, lenderId: ownerId });
    const notificationId = await createNotification(t, { recipientId: ownerId, loanId });

    await expect(
      t.mutation(api.notifications.markNotificationRead, { notificationId }),
    ).rejects.toThrow(/UNAUTHENTICATED/);
  });
});

describe("notifications.markAllNotificationsRead", () => {
  it("marks only the caller's unread notifications", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, borrowerId, toolId } = await seed(t);
    const loanId = await createLoan(t, { toolId, borrowerId, lenderId: ownerId });
    await createNotification(t, { recipientId: ownerId, loanId });
    await createNotification(t, { recipientId: ownerId, loanId });
    const othersId = await createNotification(t, { recipientId: borrowerId, loanId });

    await t.withIdentity(OWNER).mutation(api.notifications.markAllNotificationsRead, {});

    const own = await listNotificationsOf(t, ownerId);
    expect(own.every((notification) => notification.readAt !== undefined)).toBe(true);
    const others = await t.run((ctx) => ctx.db.get("notifications", othersId));
    expect(others?.readAt).toBeUndefined();
  });

  it("rejects unauthenticated callers", async () => {
    const t = convexTest(schema, modules);

    await expect(t.mutation(api.notifications.markAllNotificationsRead, {})).rejects.toThrow(
      /UNAUTHENTICATED/,
    );
  });
});
