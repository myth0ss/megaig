import { ConvexError, Infer, v } from "convex/values";
import { internal } from "./_generated/api";
import { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, MutationCtx, query, QueryCtx } from "./_generated/server";
import { writeCallHistory } from "./directMessages";
import { getAuthenticatedUser } from "./users";
import { callOutcome, signalPayload } from "./videoCallTypes";

const RING_MS = 35_000;
const ACTIVE_TIMEOUT_MS = 80_000;
const MAX_ROUNDS = 4;
const MAX_SIGNALS = 192;

function callSlot(ctx: QueryCtx, userId: Id<"users">) {
  return ctx.db.query("videoCallSlots").withIndex("by_user", (q) => q.eq("userId", userId)).unique();
}

function isLive(call: Doc<"videoCalls">) {
  return call.status === "ringing" || call.status === "active";
}

function deadline(call: Doc<"videoCalls">) {
  return call.status === "ringing" ? call.dialUntil : Math.min(call.callerSeenAt ?? 0, call.calleeSeenAt ?? 0) + ACTIVE_TIMEOUT_MS;
}

function validateDevice(device: string) {
  if (!/^[\da-f-]{36}$/i.test(device)) throw new ConvexError("Invalid calling device.");
}

function callRole(call: Doc<"videoCalls">, userId: Id<"users">): "caller" | "callee" | null {
  return call.callerId === userId ? "caller" : call.calleeId === userId ? "callee" : null;
}

function ownDevice(call: Doc<"videoCalls">, role: "caller" | "callee", device: string) {
  return (role === "caller" ? call.callerDevice : call.calleeDevice) === device;
}

async function participant(ctx: QueryCtx, callId: Id<"videoCalls">) {
  const { _id: userId } = await getAuthenticatedUser(ctx);
  const call = await ctx.db.get(callId);
  const role = call && callRole(call, userId);
  if (!call || !role) throw new ConvexError("This call is unavailable.");
  return { call, role, userId, peerId: role === "caller" ? call.calleeId : call.callerId };
}

async function activeParticipant(ctx: QueryCtx, callId: Id<"videoCalls">, device: string) {
  const entry = await participant(ctx, callId);
  if (entry.call.status !== "active" || deadline(entry.call) <= Date.now() || !ownDevice(entry.call, entry.role, device)) {
    throw new ConvexError("This call is no longer active on this device.");
  }
  return entry;
}

async function closeCall(ctx: MutationCtx, call: Doc<"videoCalls">, outcome: Infer<typeof callOutcome>) {
  await ctx.db.patch(call._id, { status: outcome });
  for (const userId of [call.callerId, call.calleeId]) {
    const slot = await callSlot(ctx, userId);
    if (slot?.callId === call._id) await ctx.db.delete(slot._id);
  }
  const signals = await ctx.db.query("videoCallSignals").withIndex("by_call_sender", (q) => q.eq("callId", call._id)).collect();
  await Promise.all(signals.map(({ _id }) => ctx.db.delete(_id)));
  await writeCallHistory(ctx, call, outcome);
  await ctx.scheduler.runAfter(24 * 60 * 60_000, internal.videoCalls.removeFinished, { callId: call._id });
}

async function reserved(ctx: MutationCtx, userId: Id<"users">) {
  const slot = await callSlot(ctx, userId);
  if (!slot) return null;
  const call = await ctx.db.get(slot.callId);
  if (!call || !isLive(call)) await ctx.db.delete(slot._id);
  else if (deadline(call) <= Date.now()) await closeCall(ctx, call, call.status === "ringing" ? "missed" : "ended");
  else return call;
  return null;
}

export const current = query({
  args: { device: v.string() },
  handler: async (ctx, { device }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const slot = await callSlot(ctx, viewer._id);
    const call = slot ? await ctx.db.get(slot.callId) : null;
    if (!call || !isLive(call)) return null;
    const role = callRole(call, viewer._id);
    if (!role || (call.status === "active" ? !ownDevice(call, role, device) : role === "caller" && call.callerDevice !== device)) return null;
    const peer = await ctx.db.get(role === "caller" ? call.calleeId : call.callerId);
    if (!peer) return null;
    return { id: call._id, threadId: call.threadId, role, status: call.status, peer: { id: peer._id, image: peer.image, username: peer.username } };
  },
});

export const status = query({
  args: { callId: v.id("videoCalls") },
  handler: async (ctx, { callId }) => {
    const viewer = await getAuthenticatedUser(ctx);
    const call = await ctx.db.get(callId);
    return call && callRole(call, viewer._id) ? call.status : null;
  },
});

export const start = mutation({
  args: { threadId: v.id("directThreads"), device: v.string() },
  handler: async (ctx, { threadId, device }) => {
    validateDevice(device);
    const viewer = await getAuthenticatedUser(ctx);
    const thread = await ctx.db.get(threadId);
    const peerId = thread?.firstUserId === viewer._id ? thread.secondUserId : thread?.secondUserId === viewer._id ? thread.firstUserId : null;
    if (!peerId || peerId === viewer._id || !(await ctx.db.get(peerId))) throw new ConvexError("Conversation unavailable.");

    const previous = await reserved(ctx, viewer._id);
    if (previous) {
      if (previous.threadId === threadId && previous.callerDevice === device && previous.callerId === viewer._id) return previous._id;
      throw new ConvexError("You already have a call in progress.");
    }
    if (await reserved(ctx, peerId)) throw new ConvexError("This person is in another call.");

    const callId = await ctx.db.insert("videoCalls", {
      threadId, callerId: viewer._id, calleeId: peerId, callerDevice: device, status: "ringing", dialUntil: Date.now() + RING_MS, round: 0, answeredRound: 0,
    });
    await ctx.db.insert("videoCallSlots", { userId: viewer._id, callId });
    await ctx.db.insert("videoCallSlots", { userId: peerId, callId });
    await ctx.scheduler.runAfter(RING_MS, internal.videoCalls.expire, { callId });
    return callId;
  },
});

export const accept = mutation({
  args: { callId: v.id("videoCalls"), device: v.string() },
  handler: async (ctx, { callId, device }) => {
    validateDevice(device);
    const { call, role } = await participant(ctx, callId);
    if (role === "callee" && call.status === "active" && call.calleeDevice === device) return;
    if (role !== "callee" || call.status !== "ringing" || deadline(call) <= Date.now()) throw new ConvexError("This invitation has ended.");
    const now = Date.now();
    await ctx.db.patch(callId, { status: "active", calleeDevice: device, callerSeenAt: now, calleeSeenAt: now });
  },
});

export const end = mutation({
  args: { callId: v.id("videoCalls"), device: v.string() },
  handler: async (ctx, { callId, device }) => {
    const { call, role } = await participant(ctx, callId);
    if (!isLive(call)) return;
    if ((call.status === "active" || role === "caller") && !ownDevice(call, role, device)) throw new ConvexError("The call is open on another device.");
    await closeCall(ctx, call, call.status === "active" ? "ended" : role === "caller" ? "cancelled" : "declined");
  },
});

export const heartbeat = mutation({
  args: { callId: v.id("videoCalls"), device: v.string() },
  handler: async (ctx, { callId, device }) => {
    const { call, role } = await participant(ctx, callId);
    if (call.status !== "active" || !ownDevice(call, role, device) || deadline(call) <= Date.now()) return;
    await ctx.db.patch(callId, role === "caller" ? { callerSeenAt: Date.now() } : { calleeSeenAt: Date.now() });
  },
});

export const expire = internalMutation({
  args: { callId: v.id("videoCalls") },
  handler: async (ctx, { callId }) => {
    const call = await ctx.db.get(callId);
    if (!call || !isLive(call)) return;
    const remaining = deadline(call) - Date.now();
    if (remaining > 0) await ctx.scheduler.runAfter(remaining, internal.videoCalls.expire, { callId });
    else await closeCall(ctx, call, call.status === "ringing" ? "missed" : "ended");
  },
});

export const removeFinished = internalMutation({
  args: { callId: v.id("videoCalls") },
  handler: async (ctx, { callId }) => {
    const call = await ctx.db.get(callId);
    if (call && !isLive(call)) await ctx.db.delete(callId);
  },
});

export const authorizeMedia = internalQuery({
  args: { callId: v.id("videoCalls"), device: v.string() },
  handler: async (ctx, { callId, device }) => (await activeParticipant(ctx, callId, device)).userId,
});

export const signals = query({
  args: { callId: v.id("videoCalls"), device: v.string() },
  handler: async (ctx, { callId, device }) => {
    const { call, role, peerId } = await participant(ctx, callId);
    if (call.status !== "active" || !ownDevice(call, role, device)) return [];
    const messages = await ctx.db.query("videoCallSignals").withIndex("by_call_sender", (q) => q.eq("callId", callId).eq("senderId", peerId)).take(MAX_SIGNALS);
    return messages.map(({ sequence, round, payload }) => ({ sequence, round, payload }));
  },
});

export const sendSignal = mutation({
  args: { callId: v.id("videoCalls"), device: v.string(), round: v.number(), payload: signalPayload },
  handler: async (ctx, { callId, device, round, payload }) => {
    const { call, role, userId } = await activeParticipant(ctx, callId, device);
    const { kind } = payload;
    if (kind === "offer" ? round !== call.round + 1 || round > MAX_ROUNDS || role !== "caller" : round !== call.round || round === 0) {
      // Replies and candidates can arrive after an offer starts a new ICE round.
      if (kind !== "offer" && round < call.round) return;
      throw new ConvexError("This connection negotiation has ended.");
    }
    if (kind === "offer" || kind === "answer") {
      if (!payload.sdp.startsWith("v=0") || payload.sdp.length > 32_768) throw new ConvexError("Invalid session description.");
      if (kind === "answer" && (role !== "callee" || call.answeredRound >= round)) throw new ConvexError("Invalid call answer.");
      await ctx.db.patch(callId, kind === "offer" ? { round } : { answeredRound: round });
    }
    if (kind === "candidate" && (!payload.candidate.startsWith("candidate:") || payload.candidate.length > 2048 ||
      (payload.sdpMid?.length ?? 0) > 64 || (payload.sdpMLineIndex !== undefined && (!Number.isInteger(payload.sdpMLineIndex) || payload.sdpMLineIndex < 0 || payload.sdpMLineIndex > 8)))) {
      throw new ConvexError("Invalid connection candidate.");
    }
    if (kind === "restart" && role !== "callee") throw new ConvexError("Invalid restart request.");
    const previous = await ctx.db.query("videoCallSignals").withIndex("by_call_sender", (q) =>
      q.eq("callId", callId).eq("senderId", userId)).order("desc").first();
    const sequence = (previous?.sequence ?? 0) + 1;
    if (sequence > MAX_SIGNALS) throw new ConvexError("Connection negotiation limit reached.");
    await ctx.db.insert("videoCallSignals", { callId, senderId: userId, round, payload, sequence });
  },
});
