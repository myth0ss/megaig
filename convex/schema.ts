import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { moderationTarget, reportReason, scanSummary } from "./moderationTypes";
import { callOutcome, callStatus, signalPayload } from "./videoCallTypes";

export default defineSchema({
  users: defineTable({
    username: v.string(), //johndoe
    fullname: v.string(), // John Doe
    email: v.string(),
    bio: v.optional(v.string()),
    image: v.string(),
    avatarStorageId: v.optional(v.id("_storage")),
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
    moderationHidden: v.optional(v.boolean()),
  }).index("by_user", ["userId"])
    .searchIndex("search_caption", { searchField: "caption" }),

  shortVideos: defineTable({
    userId: v.id("users"),
    requestId: v.string(),
    videoUrl: v.string(),
    thumbnailUrl: v.string(),
    duration: v.number(),
    caption: v.string(),
    likes: v.optional(v.number()),
    comments: v.optional(v.number()),
    viewers: v.optional(v.number()),
    moderationHidden: v.optional(v.boolean()),
    revision: v.optional(v.number()),
    replacementRequestId: v.optional(v.string()),
  }).index("by_user_request", ["userId", "requestId"]).index("by_user", ["userId"]),

  moderationCases: defineTable({
    target: moderationTarget,
    targetKey: v.string(),
    status: v.union(v.literal("open"), v.literal("hidden"), v.literal("dismissed")),
    reportCount: v.number(),
    priority: v.number(),
    scanState: v.union(v.literal("queued"), v.literal("ready"), v.literal("partial"), v.literal("failed")),
    scanRevision: v.number(),
    scan: v.optional(scanSummary),
    humanCleared: v.optional(v.boolean()),
  }).index("by_target", ["targetKey"])
    .index("by_status_priority", ["status", "priority"]),

  moderationReports: defineTable({
    caseId: v.id("moderationCases"),
    reporterId: v.id("users"),
    reason: reportReason,
    details: v.string(),
  }).index("by_case_reporter", ["caseId", "reporterId"]),

  moderationEvents: defineTable({
    caseId: v.id("moderationCases"),
    adminId: v.optional(v.id("users")),
    action: v.union(v.literal("hide"), v.literal("dismiss"), v.literal("restore")),
    note: v.string(),
  }).index("by_case", ["caseId"]),

  shortVideoLikes: defineTable({ videoId: v.id("shortVideos"), userId: v.id("users") })
    .index("by_video_user", ["videoId", "userId"]),

  shortVideoSaves: defineTable({ videoId: v.id("shortVideos"), userId: v.id("users") })
    .index("by_video_user", ["videoId", "userId"])
    .index("by_user", ["userId"]),

  shortVideoViews: defineTable({ videoId: v.id("shortVideos"), userId: v.id("users") })
    .index("by_video_user", ["videoId", "userId"]),

  shortVideoComments: defineTable({
    videoId: v.id("shortVideos"),
    userId: v.id("users"),
    content: v.string(),
    requestId: v.string(),
    parentId: v.optional(v.id("shortVideoComments")),
  }).index("by_video", ["videoId"])
    .index("by_user_request", ["userId", "requestId"]),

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
    callOutcome: v.optional(callOutcome),
    requestId: v.string(),
    body: v.string(),
    sharedPostId: v.optional(v.id("posts")),
    sharedVideoId: v.optional(v.id("shortVideos")),
    attachment: v.optional(v.object({
      storageId: v.id("_storage"),
      kind: v.union(v.literal("image"), v.literal("audio")),
      contentType: v.string(),
    })),
  })
    .index("by_thread", ["threadId"])
    .index("by_sender_request", ["senderId", "requestId"]),

  videoCalls: defineTable({
    threadId: v.id("directThreads"),
    callerId: v.id("users"),
    calleeId: v.id("users"),
    callerDevice: v.string(),
    calleeDevice: v.optional(v.string()),
    status: callStatus,
    dialUntil: v.number(),
    callerSeenAt: v.optional(v.number()),
    calleeSeenAt: v.optional(v.number()),
    round: v.number(),
    answeredRound: v.number(),
  }),

  videoCallSlots: defineTable({ userId: v.id("users"), callId: v.id("videoCalls") }).index("by_user", ["userId"]),

  videoCallSignals: defineTable({
    callId: v.id("videoCalls"), senderId: v.id("users"), round: v.number(), payload: signalPayload, sequence: v.number(),
  }).index("by_call_sender", ["callId", "senderId"]),

  notifications: defineTable({
    receiverId: v.id("users"),
    senderId: v.id("users"),
    type: v.union(v.literal("like"), v.literal("comment"), v.literal("follow")),
    postId: v.optional(v.id("posts")),
    commentId: v.optional(v.id("comments")),
    shortVideoId: v.optional(v.id("shortVideos")),
    shortVideoCommentId: v.optional(v.id("shortVideoComments")),
  })
    .index("by_receiver", ["receiverId"])
    .index("by_post", ["postId"])
    .index("by_video_sender_type", ["shortVideoId", "senderId", "type"])
    .index("by_video_comment", ["shortVideoCommentId"]),

  bookmarks: defineTable({
    userId: v.id("users"),
    postId: v.id("posts"),
  })
    .index("by_user", ["userId"])
    .index("by_post", ["postId"])
    .index("by_user_and_post", ["userId", "postId"]),
});
