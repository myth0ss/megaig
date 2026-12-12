import { mutation, query } from "./_generated/server";
import { getAuthenticatedUser } from "./users";

export const getNotifications = query({
  handler: async (ctx) => {
    const currentUser = await getAuthenticatedUser(ctx);

    const notifications = await ctx.db
      .query("notifications")
      .withIndex("by_receiver", (q) => q.eq("receiverId", currentUser._id))
      .order("desc")
      .collect();

    const notificationsWithInfo = await Promise.all(
      notifications.map(async (notification) => {
        const sender = (await ctx.db.get(notification.senderId))!;
        let post = null;
        let comment = null;

        if (notification.postId) {
          post = await ctx.db.get(notification.postId);
        }

        if (notification.type === "comment" && notification.commentId) {
          comment = await ctx.db.get(notification.commentId);
        }

        return {
          ...notification,
          sender: {
            _id: sender._id,
            username: sender.username,
            image: sender.image,
          },
          post,
          comment: comment?.content,
        };
      })
    );

    return notificationsWithInfo;
  },
});

export const unreadCount = query({
  handler: async (ctx) => {
    const viewer = await getAuthenticatedUser(ctx);
    const unseen = await ctx.db.query("notifications")
      .withIndex("by_receiver", (q) => q.eq("receiverId", viewer._id)
        .gt("_creationTime", viewer.activityReadAt ?? 0))
      .collect();
    return unseen.length;
  },
});

export const markAllRead = mutation({
  handler: async (ctx) => {
    const viewer = await getAuthenticatedUser(ctx);
    const newest = await ctx.db.query("notifications")
      .withIndex("by_receiver", (q) => q.eq("receiverId", viewer._id))
      .order("desc").first();
    if (newest && newest._creationTime > (viewer.activityReadAt ?? 0)) {
      await ctx.db.patch(viewer._id, { activityReadAt: newest._creationTime });
    }
  },
});
