import { ConvexError, v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { internal } from "./_generated/api";
import { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, MutationCtx, query } from "./_generated/server";
import { getAuthenticatedUser } from "./users";

const STORY_LIFETIME_MS = 24 * 60 * 60 * 1000;

export const listActive = query({
  handler: async (ctx) => {
    const viewer = await getAuthenticatedUser(ctx);
    const stories = await ctx.db.query("stories")
      .withIndex("by_expiration", (q) => q.gt("expiresAt", Date.now()))
      .order("desc")
      .take(150);

    const userIds = [...new Set(stories.map((story) => story.userId))];
    const users = await Promise.all(userIds.map((userId) => ctx.db.get(userId)));
    const authors = new Map(users.filter((user) => user !== null).map((user) => [user._id, user]));

    const cards = await Promise.all(stories.map(async ({ _id, _creationTime, userId, storageId, expiresAt, viewCount }) => {
      const author = authors.get(userId);
      const imageUrl = author ? await ctx.storage.getUrl(storageId) : null;
      if (!author || !imageUrl) return null;
      return { _id, _creationTime, userId, expiresAt, imageUrl, username: author.username, avatar: author.image, viewCount: viewCount ?? 0 };
    }));

    return {
      viewerId: viewer._id,
      viewerAvatar: viewer.image,
      siteUrl: process.env.CONVEX_SITE_URL ?? null,
      stories: cards.filter((story) => story !== null),
    };
  },
});

export const recordView = mutation({
  args: { storyId: v.id("stories") },
  handler: async (ctx, { storyId }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const story = await ctx.db.get(storyId);
    if (!story || story.expiresAt <= Date.now() || story.userId === viewer._id) return;
    const existing = await ctx.db.query("storyViews")
      .withIndex("by_story_viewer", (q) => q.eq("storyId", storyId).eq("viewerId", viewer._id))
      .first();
    if (existing) return;
    await ctx.db.insert("storyViews", { storyId, viewerId: viewer._id });
    await ctx.db.patch(storyId, { viewCount: (story.viewCount ?? 0) + 1 });
  },
});

export const listViewers = query({
  args: { storyId: v.id("stories"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { storyId, paginationOpts }) => {
    const owner = await getAuthenticatedUser(ctx);
    const story = await ctx.db.get(storyId);
    if (!story || story.userId !== owner._id) throw new ConvexError("Story viewers are only available to the owner.");
    const page = await ctx.db.query("storyViews")
      .withIndex("by_story", (q) => q.eq("storyId", storyId))
      .order("desc")
      .paginate(paginationOpts);
    const viewers = await Promise.all(page.page.map((view) => ctx.db.get(view.viewerId)));
    return {
      ...page,
      page: page.page.flatMap((view, index) => {
        const user = viewers[index];
        return user ? [{ userId: user._id, username: user.username, fullname: user.fullname, image: user.image, viewedAt: view._creationTime }] : [];
      }),
    };
  },
});

export const publish = internalMutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, { storageId }): Promise<Id<"stories">> => {
    const user = await getAuthenticatedUser(ctx);
    const expiresAt = Date.now() + STORY_LIFETIME_MS;
    const storyId = await ctx.db.insert("stories", { userId: user._id, storageId, expiresAt, viewCount: 0 });
    await ctx.scheduler.runAt(expiresAt, internal.stories.expire, { storyId });
    return storyId;
  },
});

async function deleteStory(ctx: MutationCtx, story: Doc<"stories">) {
  await ctx.storage.delete(story.storageId);
  await ctx.db.delete(story._id);
  await ctx.scheduler.runAfter(0, internal.stories.cleanupViews, { storyId: story._id });
}

export const cleanupViews = internalMutation({
  args: { storyId: v.id("stories") },
  handler: async (ctx, { storyId }) => {
    const views = await ctx.db.query("storyViews")
      .withIndex("by_story", (q) => q.eq("storyId", storyId)).take(100);
    await Promise.all(views.map((view) => ctx.db.delete(view._id)));
    if (views.length === 100) await ctx.scheduler.runAfter(0, internal.stories.cleanupViews, { storyId });
  },
});

export const expire = internalMutation({
  args: { storyId: v.id("stories") },
  handler: async (ctx, { storyId }) => {
    const story = await ctx.db.get(storyId);
    if (story && story.expiresAt <= Date.now()) await deleteStory(ctx, story);
  },
});

export const remove = mutation({
  args: { storyId: v.id("stories") },
  handler: async (ctx, { storyId }) => {
    const user = await getAuthenticatedUser(ctx);
    const story = await ctx.db.get(storyId);
    if (!story) return;
    if (story.userId !== user._id) throw new ConvexError("You can only delete your own story.");
    await deleteStory(ctx, story);
  },
});
