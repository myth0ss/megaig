import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({
    username: v.string(), //johndoe
    fullname: v.string(), // John Doe
    email: v.string(),
    bio: v.optional(v.string()),
    image: v.string(),
    followers: v.number(),
    following: v.number(),
    posts: v.number(),
    clerkId: v.string(),
    activityReadAt: v.optional(v.number()),
  })
    .index("by_clerk_id", ["clerkId"])
    .searchIndex("search_username", { searchField: "username" })
    .searchIndex("search_fullname", { searchField: "fullname" }),

  posts: defineTable({
    userId: v.id("users"),
    imageUrl: v.string(),
    storageId: v.id("_storage"), // will be needed when we want to delete a post
    imageUrls: v.optional(v.array(v.string())),
    storageIds: v.optional(v.array(v.id("_storage"))),
    caption: v.optional(v.string()),
    likes: v.number(),
    comments: v.number(),
  }).index("by_user", ["userId"])
    .searchIndex("search_caption", { searchField: "caption" }),

  stories: defineTable({
    userId: v.id("users"),
    storageId: v.id("_storage"),
    expiresAt: v.number(),
    viewCount: v.optional(v.number()),
  }).index("by_expiration", ["expiresAt"]),

  storyViews: defineTable({
    storyId: v.id("stories"),
    viewerId: v.id("users"),
  })
    .index("by_story", ["storyId"])
    .index("by_story_viewer", ["storyId", "viewerId"]),

  likes: defineTable({
    userId: v.id("users"),
    postId: v.id("posts"),
  })
    .index("by_post", ["postId"])
    .index("by_user_and_post", ["userId", "postId"]),

  comments: defineTable({
    userId: v.id("users"),
    postId: v.id("posts"),
    content: v.string(),
    parentId: v.optional(v.id("comments")),
  }).index("by_post", ["postId"]),

  follows: defineTable({
    followerId: v.id("users"),
    followingId: v.id("users"),
  })
    .index("by_follower", ["followerId"])
    .index("by_following", ["followingId"])
    .index("by_both", ["followerId", "followingId"]),

  directThreads: defineTable({
    firstUserId: v.id("users"),
    secondUserId: v.id("users"),
    lastMessage: v.string(),
  }).index("by_pair", ["firstUserId", "secondUserId"]),

  directInbox: defineTable({
    userId: v.id("users"),
    peerId: v.id("users"),
    threadId: v.id("directThreads"),
    updatedAt: v.number(),
    unreadCount: v.optional(v.number()),
  })
    .index("by_user_updated", ["userId", "updatedAt"])
    .index("by_thread", ["threadId"]),

  directMessages: defineTable({
    threadId: v.id("directThreads"),
    senderId: v.id("users"),
    requestId: v.string(),
    body: v.string(),
    attachment: v.optional(v.object({
      storageId: v.id("_storage"),
      kind: v.union(v.literal("image"), v.literal("audio")),
      contentType: v.string(),
    })),
  })
    .index("by_thread", ["threadId"])
    .index("by_sender_request", ["senderId", "requestId"]),

  notifications: defineTable({
    receiverId: v.id("users"),
    senderId: v.id("users"),
    type: v.union(v.literal("like"), v.literal("comment"), v.literal("follow")),
    postId: v.optional(v.id("posts")),
    commentId: v.optional(v.id("comments")),
  })
    .index("by_receiver", ["receiverId"])
    .index("by_post", ["postId"]),

  bookmarks: defineTable({
    userId: v.id("users"),
    postId: v.id("posts"),
  })
    .index("by_user", ["userId"])
    .index("by_post", ["postId"])
    .index("by_user_and_post", ["userId", "postId"]),
});
