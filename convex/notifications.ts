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
        const [sender, post, video, comment] = await Promise.all([
          ctx.db.get(notification.senderId),
          notification.postId ? ctx.db.get(notification.postId) : null,
          notification.shortVideoId ? ctx.db.get(notification.shortVideoId) : null,
          notification.shortVideoCommentId ? ctx.db.get(notification.shortVideoCommentId) :
            notification.commentId ? ctx.db.get(notification.commentId) : null,
        ]);
        if (!sender) return null;
        if (post?.moderationHidden || video?.moderationHidden || (notification.shortVideoId && !video)) return null;

        return {
          ...notification,
          sender: {
            _id: sender._id,
            username: sender.username,
            image: sender.image,
          },
          post,
          video: video ? { _id: video._id, thumbnailUrl: video.thumbnailUrl } : null,
          comment: comment?.content,
        };
      })
    );

    return notificationsWithInfo.filter((notification) => notification !== null);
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
