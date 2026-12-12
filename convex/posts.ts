import { v } from "convex/values";
import { mutation, query, QueryCtx } from "./_generated/server";
import { getAuthenticatedUser } from "./users";
import { Doc, Id } from "./_generated/dataModel";
import { queueContentScan } from "./moderation";

export const generateUploadUrl = mutation(async (ctx) => {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Unauthorized");
  return await ctx.storage.generateUploadUrl();
});

export const createPost = mutation({
  args: {
    caption: v.optional(v.string()),
    storageId: v.optional(v.id("_storage")),
    storageIds: v.optional(v.array(v.id("_storage"))),
  },

  handler: async (ctx, args) => {
    const currentUser = await getAuthenticatedUser(ctx);
    if ((args.caption?.length ?? 0) > 2200) throw new Error("Caption is too long");

    const storageIds = args.storageIds ?? (args.storageId ? [args.storageId] : []);
    if (storageIds.length < 1 || storageIds.length > 10) throw new Error("Select 1 to 10 images");
    const urls = await Promise.all(storageIds.map((id) => ctx.storage.getUrl(id)));
    if (urls.some((url) => !url)) throw new Error("Image not found");
    const imageUrls = urls as string[];

    // create post
    const postId = await ctx.db.insert("posts", {
      userId: currentUser._id,
      imageUrl: imageUrls[0],
      storageId: storageIds[0],
      imageUrls,
      storageIds,
      caption: args.caption,
      likes: 0,
      comments: 0,
    });

    // increment user's post count by 1
    await ctx.db.patch(currentUser._id, {
      posts: currentUser.posts + 1,
    });
    await queueContentScan(ctx, { kind: "post", id: postId });

    return postId;
  },
});

export const getFeedPosts = query({
  args: { followingOnly: v.optional(v.boolean()) },
  handler: async (ctx, { followingOnly }) => {
    const currentUser = await getAuthenticatedUser(ctx);

    let posts = await ctx.db.query("posts").order("desc").collect();
    if (followingOnly) {
      const follows = await ctx.db.query("follows")
        .withIndex("by_follower", (q) => q.eq("followerId", currentUser._id))
        .collect();
      const followedIds = new Set(follows.map((follow) => follow.followingId));
      posts = posts.filter((post) => followedIds.has(post.userId));
    }
    const cards = await Promise.all(posts.map((post) => getPostCard(ctx, post, currentUser._id)));
    return cards.filter((post) => post !== null);
  },
});

export const getPost = query({
  args: { postId: v.string() },
  handler: async (ctx, { postId }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const id = ctx.db.normalizeId("posts", postId);
    const post = id ? await ctx.db.get(id) : null;
    return post ? getPostCard(ctx, post, viewer._id) : null;
  },
});

export const getExplorePosts = query({
  handler: async (ctx) => {
    await getAuthenticatedUser(ctx);
    const posts = await ctx.db.query("posts").filter((q) => q.neq(q.field("moderationHidden"), true)).order("desc").take(30);
    return posts.map(({ _id, imageUrl, caption }) => ({ _id, imageUrl, caption }));
  },
});

export const searchPosts = query({
  args: { term: v.string(), hashtagOnly: v.optional(v.boolean()) },
  handler: async (ctx, { term, hashtagOnly }) => {
    await getAuthenticatedUser(ctx);
    const word = term.trim().replace(/^#/, "").slice(0, 80);
    if (word.length < 2) return [];
    const posts = await ctx.db.query("posts")
      .withSearchIndex("search_caption", (q) => q.search("caption", word))
      .take(hashtagOnly ? 100 : 30);
    const needle = `#${word.toLocaleLowerCase()}`;
    return posts.filter((post) => !post.moderationHidden && (!hashtagOnly || (post.caption ?? "").toLocaleLowerCase()
      .split(/\s+/).some((part) => part.replace(/[.,!?;:]+$/, "") === needle)))
      .slice(0, 30)
      .map(({ _id, imageUrl, caption }) => ({ _id, imageUrl, caption }));
  },
});

export const updateCaption = mutation({
  args: { postId: v.id("posts"), caption: v.string() },
  handler: async (ctx, { postId, caption }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const post = await ctx.db.get(postId);
    if (!post || post.moderationHidden) throw new Error("Post not found");
    if (post.userId !== viewer._id) throw new Error("Not authorized to edit this post");
    const text = caption.trim();
    if (text.length > 2200) throw new Error("Caption is too long");
    if (text === (post.caption ?? "")) return;
    await ctx.db.patch(postId, { caption: text });
    await queueContentScan(ctx, { kind: "post", id: postId });
  },
});

async function getPostCard(ctx: QueryCtx, post: Doc<"posts">, viewerId: Id<"users">) {
  if (post.moderationHidden) return null;
  const [author, like, bookmark] = await Promise.all([
    ctx.db.get(post.userId),
    ctx.db.query("likes").withIndex("by_user_and_post", (q) =>
      q.eq("userId", viewerId).eq("postId", post._id)
    ).first(),
    ctx.db.query("bookmarks").withIndex("by_user_and_post", (q) =>
      q.eq("userId", viewerId).eq("postId", post._id)
    ).first(),
  ]);

  if (!author) return null;
  return {
    ...post,
    author: { _id: author._id, username: author.username, image: author.image },
    isLiked: !!like,
    isBookmarked: !!bookmark,
    isOwner: author._id === viewerId,
  };
}

export const toggleLike = mutation({
  args: { postId: v.id("posts") },
  handler: async (ctx, args) => {
    const currentUser = await getAuthenticatedUser(ctx);

    const existing = await ctx.db
      .query("likes")
      .withIndex("by_user_and_post", (q) =>
        q.eq("userId", currentUser._id).eq("postId", args.postId)
      )
      .first();

    const post = await ctx.db.get(args.postId);
    if (!post || post.moderationHidden) throw new Error("Post not found");

    if (existing) {
      // remove like
      await ctx.db.delete(existing._id);
      await ctx.db.patch(args.postId, { likes: post.likes - 1 });
      return false; // unliked
    } else {
      // add like
      await ctx.db.insert("likes", {
        userId: currentUser._id,
        postId: args.postId,
      });
      await ctx.db.patch(args.postId, { likes: post.likes + 1 });

      // if it's not my post create a notification
      if (currentUser._id !== post.userId) {
        await ctx.db.insert("notifications", {
          receiverId: post.userId,
          senderId: currentUser._id,
          type: "like",
          postId: args.postId,
        });
      }
      return true; // liked
    }
  },
});

export const deletePost = mutation({
  args: { postId: v.id("posts") },
  handler: async (ctx, args) => {
    const currentUser = await getAuthenticatedUser(ctx);

    const post = await ctx.db.get(args.postId);
    if (!post) throw new Error("Post not found");

    // verify ownership
    if (post.userId !== currentUser._id) throw new Error("Not authorized to delete this post");

    // delete associated likes
    const likes = await ctx.db
      .query("likes")
      .withIndex("by_post", (q) => q.eq("postId", args.postId))
      .collect();

    for (const like of likes) {
      await ctx.db.delete(like._id);
    }

    // delete associated comments
    const comments = await ctx.db
      .query("comments")
      .withIndex("by_post", (q) => q.eq("postId", args.postId))
      .collect();

    for (const comment of comments) {
      await ctx.db.delete(comment._id);
    }

    // delete associated bookmarks
    const bookmarks = await ctx.db
      .query("bookmarks")
      .withIndex("by_post", (q) => q.eq("postId", args.postId))
      .collect();

    for (const bookmark of bookmarks) {
      await ctx.db.delete(bookmark._id);
    }

    const notifications = await ctx.db
      .query("notifications")
      .withIndex("by_post", (q) => q.eq("postId", args.postId))
      .collect();

    for (const notification of notifications) {
      await ctx.db.delete(notification._id);
    }

    // delete the storage file
    for (const storageId of new Set(post.storageIds ?? [post.storageId])) {
      await ctx.storage.delete(storageId);
    }

    // delete the post
    await ctx.db.delete(args.postId);

    // decrement user's post count by 1
    if (!post.moderationHidden) await ctx.db.patch(currentUser._id, { posts: Math.max(0, currentUser.posts - 1) });
  },
});

export const getPostsByUser = query({
  args: {
    userId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const user = args.userId ? await ctx.db.get(args.userId) : await getAuthenticatedUser(ctx);

    if (!user) throw new Error("User not found");

    const posts = await ctx.db
      .query("posts")
      .withIndex("by_user", (q) => q.eq("userId", args.userId || user._id))
      .filter((q) => q.neq(q.field("moderationHidden"), true))
      .order("desc")
      .collect();

    return posts;
  },
});
