import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { SHORT_VIDEO_CAPTION_MAX_LENGTH } from "../constants/short-videos";
import { internal } from "./_generated/api";
import { Doc, Id } from "./_generated/dataModel";
import { discardUnreportedCase, queueContentScan } from "./moderation";
import { internalMutation, internalQuery, mutation, query, MutationCtx, QueryCtx } from "./_generated/server";
import { getAuthenticatedUser } from "./users";

export const list = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const result = await ctx.db.query("shortVideos").filter((q) => q.neq(q.field("moderationHidden"), true)).order("desc").paginate(paginationOpts);
    const page = await Promise.all(result.page.map((video) => videoCard(ctx, video, viewer._id)));
    return { ...result, page: page.filter((video) => video !== null) };
  },
});

export const get = query({
  args: { videoId: v.string() },
  handler: async (ctx, { videoId }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const id = ctx.db.normalizeId("shortVideos", videoId);
    const video = id ? await ctx.db.get(id) : null;
    return video ? videoCard(ctx, video, viewer._id) : null;
  },
});

export const saved = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const result = await ctx.db.query("shortVideoSaves").withIndex("by_user", (q) =>
      q.eq("userId", viewer._id)
    ).order("desc").paginate(paginationOpts);
    const page = await Promise.all(result.page.map(async ({ videoId }) => {
      const video = await ctx.db.get(videoId);
      return video && !video.moderationHidden ? { _id: video._id, caption: video.caption, thumbnailUrl: video.thumbnailUrl, duration: video.duration } : null;
    }));
    return { ...result, page: page.filter((video) => video !== null) };
  },
});

export const byProfile = query({
  args: { userId: v.id("users"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { userId, paginationOpts }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const isOwner = viewer._id === userId;
    const videos = ctx.db.query("shortVideos").withIndex("by_user", (q) => q.eq("userId", userId));
    const result = await (isOwner ? videos : videos.filter((q) => q.neq(q.field("moderationHidden"), true))).order("desc").paginate(paginationOpts);
    return {
      ...result,
      page: result.page.map(({ _id, caption, thumbnailUrl, duration, moderationHidden, revision }) => ({
        _id, caption, duration, isOwner, revision: revision ?? 0,
        hidden: Boolean(moderationHidden), thumbnailUrl: moderationHidden ? null : thumbnailUrl,
      })),
    };
  },
});

async function loadOwnedVideo(ctx: QueryCtx, videoId: Id<"shortVideos">) {
  const viewer = await getAuthenticatedUser(ctx);
  const video = await ctx.db.get(videoId);
  if (video && video.userId !== viewer._id) throw new ConvexError("You can only manage your own videos.");
  return video;
}

function canEditVideo(video: Doc<"shortVideos"> | null): asserts video is Doc<"shortVideos"> {
  if (!video || video.moderationHidden) throw new ConvexError("This video is unavailable for editing.");
}

function checkRevision(video: Doc<"shortVideos">, revision: number) {
  if ((video.revision ?? 0) !== revision) throw new ConvexError("This video was updated. Reopen it to make changes.");
}

export const updateCaption = mutation({
  args: { videoId: v.id("shortVideos"), caption: v.string(), revision: v.number() },
  handler: async (ctx, { videoId, caption, revision }) => {
    const video = await loadOwnedVideo(ctx, videoId);
    canEditVideo(video);
    const text = caption.trim();
    if (text.length > SHORT_VIDEO_CAPTION_MAX_LENGTH) throw new ConvexError("The caption is too long.");
    if (video.caption === text) return;
    checkRevision(video, revision);
    await ctx.db.patch(videoId, { caption: text, revision: revision + 1 });
    await queueContentScan(ctx, { kind: "video", id: videoId });
  },
});

const CLEANUP_BATCH = 64;

async function deleteRelations(ctx: MutationCtx, videoId: Id<"shortVideos">) {
  const groups = await Promise.all([
    ctx.db.query("shortVideoLikes").withIndex("by_video_user", (q) => q.eq("videoId", videoId)).take(CLEANUP_BATCH),
    ctx.db.query("shortVideoSaves").withIndex("by_video_user", (q) => q.eq("videoId", videoId)).take(CLEANUP_BATCH),
    ctx.db.query("shortVideoViews").withIndex("by_video_user", (q) => q.eq("videoId", videoId)).take(CLEANUP_BATCH),
    ctx.db.query("shortVideoComments").withIndex("by_video", (q) => q.eq("videoId", videoId)).take(CLEANUP_BATCH),
    ctx.db.query("notifications").withIndex("by_video_sender_type", (q) => q.eq("shortVideoId", videoId)).take(CLEANUP_BATCH),
  ]);
  await Promise.all(groups.flat().map(({ _id }) => ctx.db.delete(_id)));
  if (groups.some((rows) => rows.length === CLEANUP_BATCH)) await ctx.scheduler.runAfter(0, internal.shortVideos.removeRelations, { videoId });
}

export const remove = mutation({
  args: { videoId: v.id("shortVideos") },
  handler: async (ctx, { videoId }) => {
    const video = await loadOwnedVideo(ctx, videoId);
    if (!video) return;
    await ctx.db.delete(videoId);
    await discardUnreportedCase(ctx, { kind: "video", id: videoId });
    await deleteRelations(ctx, videoId);
    await ctx.scheduler.runAfter(0, internal.shortVideoAssets.remove, { videoUrl: video.videoUrl, attempt: 0 });
  },
});

export const removeRelations = internalMutation({
  args: { videoId: v.id("shortVideos") }, handler: async (ctx, { videoId }) => await deleteRelations(ctx, videoId),
});

export const setLike = mutation({
  args: { videoId: v.id("shortVideos"), liked: v.boolean() },
  handler: async (ctx, { videoId, liked }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const video = await ctx.db.get(videoId);
    if (!video || video.moderationHidden) throw new ConvexError("This video is no longer available.");
    const like = await videoLike(ctx, videoId, viewer._id);
    if (liked && !like) {
      await ctx.db.insert("shortVideoLikes", { videoId, userId: viewer._id });
      await ctx.db.patch(videoId, { likes: (video.likes ?? 0) + 1 });
      if (viewer._id !== video.userId) {
        await ctx.db.insert("notifications", { type: "like", senderId: viewer._id, receiverId: video.userId, shortVideoId: videoId });
      }
    } else if (!liked && like) {
      await ctx.db.delete(like._id);
      await ctx.db.patch(videoId, { likes: Math.max(0, (video.likes ?? 0) - 1) });
      const notification = await ctx.db.query("notifications").withIndex("by_video_sender_type", (q) =>
        q.eq("shortVideoId", videoId).eq("senderId", viewer._id).eq("type", "like")
      ).unique();
      if (notification) await ctx.db.delete(notification._id);
    }
  },
});

export const setSaved = mutation({
  args: { videoId: v.id("shortVideos"), saved: v.boolean() },
  handler: async (ctx, { videoId, saved }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const video = await ctx.db.get(videoId);
    if (!video || video.moderationHidden) throw new ConvexError("This video is no longer available.");
    const entry = await videoSave(ctx, videoId, viewer._id);
    if (saved && !entry) await ctx.db.insert("shortVideoSaves", { videoId, userId: viewer._id });
    else if (!saved && entry) await ctx.db.delete(entry._id);
  },
});

export const recordView = mutation({
  args: { videoId: v.id("shortVideos") },
  handler: async (ctx, { videoId }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const video = await ctx.db.get(videoId);
    if (!video || video.moderationHidden) return;
    const alreadyViewed = await ctx.db.query("shortVideoViews").withIndex("by_video_user", (q) =>
      q.eq("videoId", videoId).eq("userId", viewer._id)
    ).unique();
    if (alreadyViewed) return;
    await ctx.db.insert("shortVideoViews", { videoId, userId: viewer._id });
    await ctx.db.patch(videoId, { viewers: (video.viewers ?? 0) + 1 });
  },
});

function videoLike(ctx: QueryCtx, videoId: Id<"shortVideos">, userId: Id<"users">) {
  return ctx.db.query("shortVideoLikes").withIndex("by_video_user", (q) => q.eq("videoId", videoId).eq("userId", userId)).unique();
}

function videoSave(ctx: QueryCtx, videoId: Id<"shortVideos">, userId: Id<"users">) {
  return ctx.db.query("shortVideoSaves").withIndex("by_video_user", (q) => q.eq("videoId", videoId).eq("userId", userId)).unique();
}

async function videoCard(ctx: QueryCtx, video: Doc<"shortVideos">, viewerId: Id<"users">) {
  if (video.moderationHidden) return null;
  const { _id, userId, caption, videoUrl, thumbnailUrl, duration } = video;
  const isOwner = viewerId === userId;
  const [author, like, save, follow] = await Promise.all([
    ctx.db.get(userId), videoLike(ctx, _id, viewerId), videoSave(ctx, _id, viewerId),
    isOwner ? null : ctx.db.query("follows").withIndex("by_both", (q) => q.eq("followerId", viewerId).eq("followingId", userId)).first(),
  ]);
  if (!author) return null;
  return {
    _id, caption, videoUrl, thumbnailUrl, duration, isOwner, revision: video.revision ?? 0,
    likes: video.likes ?? 0, comments: video.comments ?? 0, viewers: video.viewers ?? 0,
    liked: Boolean(like), saved: Boolean(save), following: Boolean(follow),
    author: { id: author._id, username: author.username, image: author.image },
  };
}

export const uploadInfo = query({
  args: {},
  handler: async (ctx) => {
    await getAuthenticatedUser(ctx);
    return {
      siteUrl: process.env.CONVEX_SITE_URL ?? null,
      available: Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET),
    };
  },
});

function findUpload(ctx: QueryCtx, userId: Id<"users">, requestId: string) {
  return ctx.db.query("shortVideos").withIndex("by_user_request", (q) =>
    q.eq("userId", userId).eq("requestId", requestId)
  ).unique();
}

export const existingUpload = internalQuery({
  args: { requestId: v.string() },
  handler: async (ctx, { requestId }) => {
    const user = await getAuthenticatedUser(ctx);
    return (await findUpload(ctx, user._id, requestId))?._id ?? null;
  },
});

export const checkReplacement = internalQuery({
  args: { videoId: v.string(), requestId: v.string(), revision: v.number() },
  handler: async (ctx, { videoId, requestId, revision }) => {
    const id = ctx.db.normalizeId("shortVideos", videoId);
    const video = id && await loadOwnedVideo(ctx, id);
    canEditVideo(video);
    const reused = video.replacementRequestId === requestId;
    if (!reused) checkRevision(video, revision);
    return { id: video._id, reused };
  },
});

export const publish = internalMutation({
  args: {
    requestId: v.string(),
    caption: v.string(),
    videoUrl: v.string(),
    thumbnailUrl: v.string(),
    duration: v.number(),
    replacement: v.optional(v.object({ id: v.id("shortVideos"), revision: v.number() })),
  },
  handler: async (ctx, { replacement, ...args }) => {
    if (replacement) {
      const video = await loadOwnedVideo(ctx, replacement.id);
      canEditVideo(video);
      if (video.replacementRequestId === args.requestId) return { id: video._id, reused: true };
      checkRevision(video, replacement.revision);
      const { requestId, ...media } = args;
      await ctx.db.patch(video._id, { ...media, revision: replacement.revision + 1, replacementRequestId: requestId });
      await queueContentScan(ctx, { kind: "video", id: video._id });
      if (video.videoUrl !== media.videoUrl) await ctx.scheduler.runAfter(0, internal.shortVideoAssets.remove, { videoUrl: video.videoUrl, attempt: 0 });
      return { id: video._id, reused: false };
    }
    const user = await getAuthenticatedUser(ctx);
    const existing = await findUpload(ctx, user._id, args.requestId);
    if (existing) return { id: existing._id, reused: true };
    const id = await ctx.db.insert("shortVideos", { ...args, userId: user._id, likes: 0, comments: 0, viewers: 0 });
    await queueContentScan(ctx, { kind: "video", id });
    return { id, reused: false };
  },
});
