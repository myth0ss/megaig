import { SHORT_VIDEO_COMMENT_MAX_LENGTH } from "../constants/short-videos";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getAuthenticatedUser } from "./users";

export const list = query({
  args: { videoId: v.id("shortVideos"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { videoId, paginationOpts }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const video = await ctx.db.get(videoId);
    if (!video || video.moderationHidden) return { page: [], isDone: true, continueCursor: "" };
    const result = await ctx.db.query("shortVideoComments").withIndex("by_video", (q) =>
      q.eq("videoId", videoId)
    ).order("desc").paginate(paginationOpts);
    const page = await Promise.all(result.page.map(async (comment) => {
      const [user, parent] = await Promise.all([ctx.db.get(comment.userId), comment.parentId ? ctx.db.get(comment.parentId) : null]);
      if (!user) return null;
      const parentUser = parent ? await ctx.db.get(parent.userId) : null;
      return {
        _id: comment._id, _creationTime: comment._creationTime, content: comment.content,
        author: { id: user._id, username: user.username, image: user.image },
        replyTo: parentUser?.username ?? null, isReply: Boolean(comment.parentId),
        canDelete: viewer._id === comment.userId || viewer._id === video.userId,
      };
    }));
    return { ...result, page: page.filter((comment) => comment !== null) };
  },
});

export const add = mutation({
  args: { videoId: v.id("shortVideos"), content: v.string(), requestId: v.string(), parentId: v.optional(v.id("shortVideoComments")) },
  handler: async (ctx, { videoId, content, requestId, parentId }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const text = content.trim();
    if (!text || text.length > SHORT_VIDEO_COMMENT_MAX_LENGTH) throw new ConvexError("Write a comment of 1 to 1000 characters.");
    if (!requestId || requestId.length > 64) throw new ConvexError("Invalid comment request.");

    const previous = await ctx.db.query("shortVideoComments").withIndex("by_user_request", (q) =>
      q.eq("userId", viewer._id).eq("requestId", requestId)
    ).unique();
    if (previous) {
      if (previous.videoId !== videoId || previous.parentId !== parentId || previous.content !== text) {
        throw new ConvexError("This comment request was already used.");
      }
      return previous._id;
    }

    const video = await ctx.db.get(videoId);
    if (!video || video.moderationHidden) throw new ConvexError("This video is no longer available.");
    const parent = parentId ? await ctx.db.get(parentId) : null;
    if (parentId && parent?.videoId !== videoId) throw new ConvexError("This comment is no longer available.");

    const id = await ctx.db.insert("shortVideoComments", { videoId, userId: viewer._id, content: text, requestId, parentId });
    await ctx.db.patch(videoId, { comments: (video.comments ?? 0) + 1 });
    const recipients = new Set([video.userId, ...(parent ? [parent.userId] : [])]);
    recipients.delete(viewer._id);
    await Promise.all([...recipients].map((receiverId) => ctx.db.insert("notifications", {
      receiverId, senderId: viewer._id, type: "comment", shortVideoId: videoId, shortVideoCommentId: id,
    })));
    return id;
  },
});

export const remove = mutation({
  args: { commentId: v.id("shortVideoComments") },
  handler: async (ctx, { commentId }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const comment = await ctx.db.get(commentId);
    if (!comment) return;
    const video = await ctx.db.get(comment.videoId);
    if (viewer._id !== comment.userId && viewer._id !== video?.userId) throw new ConvexError("You cannot delete this comment.");
    const notifications = await ctx.db.query("notifications").withIndex("by_video_comment", (q) => q.eq("shortVideoCommentId", commentId)).collect();
    await Promise.all(notifications.map(({ _id }) => ctx.db.delete(_id)));
    await ctx.db.delete(commentId);
    if (video) await ctx.db.patch(video._id, { comments: Math.max(0, (video.comments ?? 0) - 1) });
  },
});
