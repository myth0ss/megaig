import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { DIRECT_MESSAGE_MAX_LENGTH, directMediaType } from "../constants/messages";
import { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, MutationCtx, query, QueryCtx } from "./_generated/server";
import { getAuthenticatedUser } from "./users";
import { callOutcomeLabels } from "./videoCallTypes";

function pair(a: Id<"users">, b: Id<"users">) {
  return a < b ? { firstUserId: a, secondUserId: b } : { firstUserId: b, secondUserId: a };
}

function findThread(ctx: QueryCtx, fields: ReturnType<typeof pair>) {
  return ctx.db.query("directThreads").withIndex("by_pair", (q) =>
    q.eq("firstUserId", fields.firstUserId).eq("secondUserId", fields.secondUserId)
  ).unique();
}

function canRead(thread: Doc<"directThreads"> | null, userId: Id<"users">) {
  return thread?.firstUserId === userId || thread?.secondUserId === userId;
}

export const inbox = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const page = await ctx.db.query("directInbox")
      .withIndex("by_user_updated", (q) => q.eq("userId", viewer._id))
      .order("desc")
      .paginate(paginationOpts);

    const rows = await Promise.all(page.page.map(async ({ threadId, peerId, updatedAt, unreadCount }) => {
      const [thread, peer] = await Promise.all([ctx.db.get(threadId), ctx.db.get(peerId)]);
      if (!thread || !peer) return null;
      return { threadId, peerId, username: peer.username, image: peer.image, preview: thread.lastMessage, updatedAt, unreadCount: unreadCount ?? 0 };
    }));
    return { ...page, page: rows.filter((row) => row !== null) };
  },
});

export const unreadTotal = query({
  handler: async (ctx) => {
    const viewer = await getAuthenticatedUser(ctx);
    const rows = await ctx.db.query("directInbox")
      .withIndex("by_user_updated", (q) => q.eq("userId", viewer._id)).collect();
    return rows.reduce((total, row) => total + (row.unreadCount ?? 0), 0);
  },
});

export const markRead = mutation({
  args: { threadId: v.id("directThreads") },
  handler: async (ctx, { threadId }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const thread = await ctx.db.get(threadId);
    if (!canRead(thread, viewer._id)) throw new ConvexError("Conversation not available.");
    const rows = await ctx.db.query("directInbox")
      .withIndex("by_thread", (q) => q.eq("threadId", threadId)).collect();
    const inbox = rows.find((row) => row.userId === viewer._id);
    if (inbox?.unreadCount) await ctx.db.patch(inbox._id, { unreadCount: 0 });
  },
});

export const getThread = query({
  args: { peerId: v.string() },
  handler: async (ctx, { peerId }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const id = ctx.db.normalizeId("users", peerId);
    if (!id || id === viewer._id) return null;
    const [peer, thread] = await Promise.all([ctx.db.get(id), findThread(ctx, pair(viewer._id, id))]);
    if (!peer) return null;
    return {
      peer: { _id: peer._id, username: peer.username, fullname: peer.fullname, image: peer.image },
      threadId: thread?._id ?? null,
      siteUrl: process.env.CONVEX_SITE_URL ?? null,
    };
  },
});

export const messages = query({
  args: { threadId: v.id("directThreads"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { threadId, paginationOpts }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const thread = await ctx.db.get(threadId);
    if (!canRead(thread, viewer._id)) {
      throw new ConvexError("Conversation not available.");
    }

    const page = await ctx.db.query("directMessages")
      .withIndex("by_thread", (q) => q.eq("threadId", threadId))
      .order("desc")
      .paginate(paginationOpts);
    return {
      ...page,
    page: await Promise.all(page.page.map(async ({ _id, _creationTime, senderId, body, attachment, sharedPostId, sharedVideoId, callOutcome }) => {
        const [post, video] = await Promise.all([
          sharedPostId ? ctx.db.get(sharedPostId) : null,
          sharedVideoId ? ctx.db.get(sharedVideoId) : null,
        ]);
        const authorId = post?.userId ?? video?.userId;
        const author = authorId ? await ctx.db.get(authorId) : null;
        return {
        _id, _creationTime, body, callOutcome, mine: senderId === viewer._id,
          attachment: attachment ? { kind: attachment.kind, contentType: attachment.contentType } : null,
          sharedPost: sharedPostId ? {
            id: sharedPostId,
            preview: post && !post.moderationHidden && author ? {
              imageUrl: post.imageUrls?.[0] ?? post.imageUrl,
              caption: post.caption?.slice(0, 160) ?? "",
              username: author.username,
            } : null,
          } : null,
          sharedVideo: sharedVideoId ? {
            id: sharedVideoId,
            preview: video && !video.moderationHidden && author ? {
              imageUrl: video.thumbnailUrl,
              caption: video.caption.slice(0, 160),
              username: author.username,
            } : null,
          } : null,
        };
      })),
    };
  },
});

export const send = mutation({
  args: { recipientId: v.id("users"), body: v.string(), requestId: v.string() },
  handler: async (ctx, { recipientId, body, requestId }) => {
    const text = body.trim();
    if (!text || text.length > DIRECT_MESSAGE_MAX_LENGTH) throw new ConvexError("Invalid message length.");
    return (await writeMessage(ctx, recipientId, requestId, { body: text })).id;
  },
});

export const sharePost = mutation({
  args: { recipientId: v.id("users"), postId: v.id("posts"), requestId: v.string() },
  handler: async (ctx, { recipientId, postId, requestId }) => {
    return (await writeMessage(ctx, recipientId, requestId, { body: "", sharedPostId: postId })).id;
  },
});

export const shareVideo = mutation({
  args: { recipientId: v.id("users"), videoId: v.id("shortVideos"), requestId: v.string() },
  handler: async (ctx, { recipientId, videoId, requestId }) => {
    return (await writeMessage(ctx, recipientId, requestId, { body: "", sharedVideoId: videoId })).id;
  },
});

export const sendAttachment = internalMutation({
  args: { recipientId: v.string(), requestId: v.string(), storageId: v.id("_storage"), contentType: v.string() },
  handler: async (ctx, { recipientId, requestId, storageId, contentType }) => {
    const recipient = ctx.db.normalizeId("users", recipientId);
    const media = directMediaType(contentType);
    if (!recipient || !media) throw new ConvexError("Invalid attachment.");
    return writeMessage(ctx, recipient, requestId, {
      body: "",
      attachment: { kind: media.kind, storageId, contentType },
    });
  },
});

export const getAttachment = internalQuery({
  args: { messageId: v.string() },
  handler: async (ctx, { messageId }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const id = ctx.db.normalizeId("directMessages", messageId);
    const message = id ? await ctx.db.get(id) : null;
    if (!message?.attachment || !canRead(await ctx.db.get(message.threadId), viewer._id)) return null;
    return message.attachment;
  },
});

async function writeMessage(
  ctx: MutationCtx,
  recipientId: Id<"users">,
  requestId: string,
  content: Pick<Doc<"directMessages">, "body" | "attachment" | "sharedPostId" | "sharedVideoId">,
) {
  const { body, attachment, sharedPostId, sharedVideoId } = content;
  const sender = await getAuthenticatedUser(ctx);
  if (!requestId || requestId.length > 64 || requestId.startsWith("call:")) throw new ConvexError("Invalid message request.");
  if (sender._id === recipientId || !(await ctx.db.get(recipientId))) {
    throw new ConvexError("Recipient not available.");
  }

  const fields = pair(sender._id, recipientId);
  const existingMessage = await ctx.db.query("directMessages").withIndex("by_sender_request", (q) =>
    q.eq("senderId", sender._id).eq("requestId", requestId)
  ).unique();
  const thread = await findThread(ctx, fields);
  if (existingMessage) {
    if (existingMessage.threadId !== thread?._id || existingMessage.body !== body ||
        existingMessage.attachment?.contentType !== attachment?.contentType || existingMessage.sharedPostId !== sharedPostId ||
        existingMessage.sharedVideoId !== sharedVideoId) {
      throw new ConvexError("This message request was already used.");
    }
    return { id: existingMessage._id, reused: true };
  }

  const sharedId = sharedPostId ?? sharedVideoId;
  if (sharedId) {
    const target = await ctx.db.get(sharedId);
    if (!target || target.moderationHidden) throw new ConvexError(sharedPostId ? "This post is no longer available." : "This video is no longer available.");
  }

  let lastMessage = body.slice(0, 160);
  if (attachment) lastMessage = attachment.kind === "image" ? "Photo" : "Voice message";
  if (sharedPostId) lastMessage = "Shared a post";
  if (sharedVideoId) lastMessage = "Shared a video";
  const updatedAt = Date.now();
  const threadId = thread?._id ?? await ctx.db.insert("directThreads", { ...fields, lastMessage });

  if (thread) {
    await updateConversation(ctx, threadId, lastMessage, updatedAt, recipientId);
  } else {
    await Promise.all([
      ctx.db.insert("directInbox", { userId: sender._id, peerId: recipientId, threadId, updatedAt, unreadCount: 0 }),
      ctx.db.insert("directInbox", { userId: recipientId, peerId: sender._id, threadId, updatedAt, unreadCount: 1 }),
    ]);
  }

  const id = await ctx.db.insert("directMessages", { threadId, senderId: sender._id, requestId, ...content });
  return { id, reused: false };
}

async function updateConversation(ctx: MutationCtx, threadId: Id<"directThreads">, lastMessage: string, updatedAt: number, unreadFor?: Id<"users">) {
  await ctx.db.patch(threadId, { lastMessage });
  const entries = await ctx.db.query("directInbox").withIndex("by_thread", (q) => q.eq("threadId", threadId)).collect();
  await Promise.all(entries.map((entry) => ctx.db.patch(entry._id, {
    updatedAt,
    unreadCount: entry.userId === unreadFor ? (entry.unreadCount ?? 0) + 1 : (entry.unreadCount ?? 0),
  })));
}

export async function writeCallHistory(ctx: MutationCtx, call: Doc<"videoCalls">, outcome: keyof typeof callOutcomeLabels) {
  const { _id, threadId, callerId, calleeId } = call;
  if (!(await ctx.db.get(threadId))) return;
  const body = callOutcomeLabels[outcome];
  await updateConversation(ctx, threadId, body, Date.now(), outcome === "missed" ? calleeId : undefined);
  await ctx.db.insert("directMessages", { threadId, senderId: callerId, requestId: `call:${_id}`, body, callOutcome: outcome });
}
