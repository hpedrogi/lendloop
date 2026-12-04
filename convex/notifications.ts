import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { requireUser } from "./lib/auth";
import {
  MARK_ALL_NOTIFICATIONS_BATCH,
  NOTIFICATIONS_LIMIT,
  UNREAD_NOTIFICATIONS_CAP,
  type ErrorCode,
} from "./lib/constants";
import { notificationTypeValidator } from "./lib/validators";

// Only what the bell renders: the type picks the wording and the screen to
// open, the tool name makes it readable. The other party's name or contact is
// never needed here.
const notificationItemValidator = v.object({
  _id: v.id("notifications"),
  type: notificationTypeValidator,
  toolName: v.string(),
  createdAt: v.number(),
  isRead: v.boolean(),
});

export const listMyNotifications = query({
  args: {},
  returns: v.object({
    notifications: v.array(notificationItemValidator),
    unreadCount: v.number(),
    hasMoreUnread: v.boolean(),
  }),
  handler: async (ctx) => {
    const user = await requireUser(ctx);

    const latest = await ctx.db
      .query("notifications")
      .withIndex("by_recipientId", (q) => q.eq("recipientId", user._id))
      .order("desc")
      .take(NOTIFICATIONS_LIMIT);
    const notifications = await Promise.all(
      latest.map(async (notification) => {
        const loan = await ctx.db.get("loans", notification.loanId);
        const tool = loan === null ? null : await ctx.db.get("tools", loan.toolId);
        return {
          _id: notification._id,
          type: notification.type,
          toolName: tool?.name ?? "",
          createdAt: notification._creationTime,
          isRead: notification.readAt !== undefined,
        };
      }),
    );

    // One extra row tells "exactly the cap" apart from "more than the cap".
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_recipientId_and_readAt", (q) =>
        q.eq("recipientId", user._id).eq("readAt", undefined),
      )
      .take(UNREAD_NOTIFICATIONS_CAP + 1);

    return {
      notifications,
      unreadCount: Math.min(unread.length, UNREAD_NOTIFICATIONS_CAP),
      hasMoreUnread: unread.length > UNREAD_NOTIFICATIONS_CAP,
    };
  },
});

export const markNotificationRead = mutation({
  args: { notificationId: v.id("notifications") },
  returns: v.null(),
  handler: async (ctx, { notificationId }) => {
    const user = await requireUser(ctx);
    const notification = await ctx.db.get("notifications", notificationId);
    // Someone else's notification is reported as missing, so ids cannot be probed.
    if (notification === null || notification.recipientId !== user._id) {
      throw new ConvexError({ code: "NOT_FOUND" satisfies ErrorCode });
    }
    if (notification.readAt === undefined) {
      await ctx.db.patch("notifications", notificationId, { readAt: Date.now() });
    }
    return null;
  },
});

export const markAllNotificationsRead = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    // Read first, then write: setting readAt moves each row out of the range.
    const unread: Doc<"notifications">[] = await ctx.db
      .query("notifications")
      .withIndex("by_recipientId_and_readAt", (q) =>
        q.eq("recipientId", user._id).eq("readAt", undefined),
      )
      .take(MARK_ALL_NOTIFICATIONS_BATCH);
    const readAt = Date.now();
    for (const notification of unread) {
      await ctx.db.patch("notifications", notification._id, { readAt });
    }
    return null;
  },
});
