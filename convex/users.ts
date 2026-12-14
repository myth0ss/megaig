import { Id } from "./_generated/dataModel";
import { internalMutation, mutation, MutationCtx, query, QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";

export const createUser = mutation({
  args: {
    username: v.string(),
    fullname: v.string(),
    image: v.string(),
    bio: v.optional(v.string()),
    email: v.string(),
    clerkId: v.string(),
  },

  handler: async (ctx, args) => {
    const existingUser = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", args.clerkId))
      .first();

    if (existingUser) return;

    // create a user in db
    await ctx.db.insert("users", {
      username: args.username,
      fullname: args.fullname,
      email: args.email,
      bio: args.bio,
      image: args.image,
      clerkId: args.clerkId,
      followers: 0,
      following: 0,
      posts: 0,
    });
  },
});

export const getUserByClerkId = query({
  args: { clerkId: v.string() },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", args.clerkId))
      .unique();

    return user;
  },
});

export const updateProfile = mutation({
  args: {
    fullname: v.string(),
    bio: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const currentUser = await getAuthenticatedUser(ctx);

    await ctx.db.patch(currentUser._id, {
      fullname: args.fullname,
      bio: args.bio,
    });
  },
});

export const myProfile = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const user = await ctx.db.query("users").withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject)).first();
    return user && { ...user, siteUrl: process.env.CONVEX_SITE_URL ?? null };
  },
});

export const setProfilePhoto = internalMutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, { storageId }) => {
    const user = await getAuthenticatedUser(ctx);
    const image = await ctx.storage.getUrl(storageId);
    if (!image) throw new Error("Profile photo unavailable");
    await ctx.db.patch(user._id, { image, avatarStorageId: storageId });
    if (user.avatarStorageId && user.avatarStorageId !== storageId) await ctx.storage.delete(user.avatarStorageId);
  },
});

export async function getAuthenticatedUser(ctx: QueryCtx | MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Unauthorized");

  const currentUser = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
    .first();

  if (!currentUser) throw new Error("User not found");

  return currentUser;
}

export const getUserProfile = query({
  args: { id: v.id("users") },
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.id);
    if (!user) throw new Error("User not found");

    return user;
  },
});

export const searchProfiles = query({
  args: { term: v.string() },
  handler: async (ctx, { term }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const text = term.trim().replace(/^@/, "").slice(0, 80);
    if (!text) return [];

    const [byUsername, byName] = await Promise.all([
      ctx.db.query("users").withSearchIndex("search_username", (q) => q.search("username", text)).take(21),
      ctx.db.query("users").withSearchIndex("search_fullname", (q) => q.search("fullname", text)).take(21),
    ]);

    return [...new Map([...byUsername, ...byName].map((user) => [user._id, user])).values()]
      .filter((user) => user._id !== viewer._id)
      .slice(0, 20)
      .map(({ _id, username, fullname, image }) => ({ _id, username, fullname, image }));
  },
});

export const listConnections = query({
  args: {
    userId: v.id("users"),
    kind: v.union(v.literal("followers"), v.literal("following")),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, { userId, kind, paginationOpts }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const followers = kind === "followers";
    const connections = followers
      ? ctx.db.query("follows").withIndex("by_following", (q) => q.eq("followingId", userId))
      : ctx.db.query("follows").withIndex("by_follower", (q) => q.eq("followerId", userId));
    const page = await connections.order("desc").paginate(paginationOpts);
    const profiles = await Promise.all(page.page.map((follow) =>
      ctx.db.get(followers ? follow.followerId : follow.followingId)
    ));

    return {
      ...page,
      page: profiles.filter((profile) => profile !== null).map(({ _id, username, fullname, image }) => ({
        _id, username, fullname, image, isViewer: _id === viewer._id,
      })),
    };
  },
});

export const isFollowing = query({
  args: { followingId: v.id("users") },
  handler: async (ctx, args) => {
    const currentUser = await getAuthenticatedUser(ctx);

    const follow = await ctx.db
      .query("follows")
      .withIndex("by_both", (q) =>
        q.eq("followerId", currentUser._id).eq("followingId", args.followingId)
      )
      .first();

    return !!follow;
  },
});

export const toggleFollow = mutation({
  args: { followingId: v.id("users") },
  handler: async (ctx, args) => {
    const currentUser = await getAuthenticatedUser(ctx);

    const existing = await ctx.db
      .query("follows")
      .withIndex("by_both", (q) =>
        q.eq("followerId", currentUser._id).eq("followingId", args.followingId)
      )
      .first();

    if (existing) {
      // unfollow
      await ctx.db.delete(existing._id);
      await updateFollowCounts(ctx, currentUser._id, args.followingId, false);
    } else {
      // follow
      await ctx.db.insert("follows", {
        followerId: currentUser._id,
        followingId: args.followingId,
      });
      await updateFollowCounts(ctx, currentUser._id, args.followingId, true);

      // create a notification
      await ctx.db.insert("notifications", {
        receiverId: args.followingId,
        senderId: currentUser._id,
        type: "follow",
      });
    }
  },
});

async function updateFollowCounts(
  ctx: MutationCtx,
  followerId: Id<"users">,
  followingId: Id<"users">,
  isFollow: boolean
) {
  const follower = await ctx.db.get(followerId);
  const following = await ctx.db.get(followingId);

  if (follower && following) {
    await ctx.db.patch(followerId, {
      following: follower.following + (isFollow ? 1 : -1),
    });
    await ctx.db.patch(followingId, {
      followers: following.followers + (isFollow ? 1 : -1),
    });
  }
}
