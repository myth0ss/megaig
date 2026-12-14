import { v } from "convex/values";

export const callOutcome = v.union(v.literal("missed"), v.literal("declined"), v.literal("cancelled"), v.literal("ended"));
export const callStatus = v.union(v.literal("ringing"), v.literal("active"), callOutcome);

export const signalPayload = v.union(
  v.object({ kind: v.literal("offer"), sdp: v.string() }),
  v.object({ kind: v.literal("answer"), sdp: v.string() }),
  v.object({ kind: v.literal("candidate"), candidate: v.string(), sdpMid: v.optional(v.string()), sdpMLineIndex: v.optional(v.number()) }),
  v.object({ kind: v.literal("restart") }),
);

export const callOutcomeLabels = {
  missed: "Missed video call",
  declined: "Video call declined",
  cancelled: "Video call cancelled",
  ended: "Video call ended",
} as const;
