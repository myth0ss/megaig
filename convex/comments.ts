import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getAuthenticatedUser } from "./users";

export const addComment = mutation({
  args: {
    content: v.string(),
    postId: v.id("posts"),
    parentId: v.optional(v.id("comments")),
  },
  handler: async (ctx, args) => {
    const currentUser = await getAuthenticatedUser(ctx);
    const content = args.content.trim();
    if (!content || content.length > 1000) throw new ConvexError("Comment must be 1 to 1000 characters.");

    const post = await ctx.db.get(args.postId);
    if (!post || post.moderationHidden) throw new ConvexError("Post not found");
    const parent = args.parentId ? await ctx.db.get(args.parentId) : null;
    if (args.parentId && (!parent || parent.postId !== args.postId)) {
      throw new ConvexError("Reply target not found.");
    }

    const commentId = await ctx.db.insert("comments", {
      userId: currentUser._id,
      postId: args.postId,
      content,
      ...(parent ? { parentId: parent._id } : {}),
    });

    // increment comment count by 1
    await ctx.db.patch(args.postId, { comments: post.comments + 1 });

    const recipients = new Set([post.userId, ...(parent ? [parent.userId] : [])]);
    recipients.delete(currentUser._id);
    for (const receiverId of recipients) {
      await ctx.db.insert("notifications", {
        receiverId,
        senderId: currentUser._id,
        type: "comment",
        postId: args.postId,
        commentId,
      });
    }

    return commentId;
  },
});

export const deleteComment = mutation({
  args: { commentId: v.id("comments") },
  handler: async (ctx, { commentId }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const comment = await ctx.db.get(commentId);
    if (!comment) throw new ConvexError("Comment not found.");
    if (comment.userId !== viewer._id) throw new ConvexError("You can only delete your own comment.");
    const post = await ctx.db.get(comment.postId);
    const notifications = await ctx.db.query("notifications")
      .withIndex("by_post", (q) => q.eq("postId", comment.postId)).collect();
    await Promise.all(notifications.filter((item) => item.commentId === commentId)
      .map((item) => ctx.db.delete(item._id)));
    await ctx.db.delete(commentId);
    if (post) await ctx.db.patch(post._id, { comments: Math.max(0, post.comments - 1) });
  },
});

export const getComments = query({
  args: { postId: v.id("posts") },
  handler: async (ctx, args) => {
    const viewer = await getAuthenticatedUser(ctx);
    const post = await ctx.db.get(args.postId);
    if (!post || post.moderationHidden) return [];
    const comments = await ctx.db
      .query("comments")
      .withIndex("by_post", (q) => q.eq("postId", args.postId))
      .collect();

    const userIds = [...new Set(comments.map((comment) => comment.userId))];
    const users = await Promise.all(userIds.map((id) => ctx.db.get(id)));
    const userById = new Map(userIds.map((id, index) => [id, users[index]]));
    const commentById = new Map(comments.map((comment) => [comment._id, comment]));
    return comments.flatMap((comment) => {
      const user = userById.get(comment.userId);
      if (!user) return [];
      const parent = comment.parentId ? commentById.get(comment.parentId) : null;
      const parentUser = parent ? userById.get(parent.userId) : null;
      return [{
        ...comment,
        user: { fullname: user.fullname, username: user.username, image: user.image },
        replyTo: parentUser?.username ?? null,
        isOwner: comment.userId === viewer._id,
      }];
    });
  },
});
