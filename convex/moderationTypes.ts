import { v } from "convex/values";

export const moderationTarget = v.union(
  v.object({ kind: v.literal("post"), id: v.id("posts") }),
  v.object({ kind: v.literal("video"), id: v.id("shortVideos") }),
);

export const reportReason = v.union(
  v.literal("sexual"), v.literal("harassment"), v.literal("violence"), v.literal("spam"), v.literal("other"),
);

export const scanSummary = v.object({
  mediaChecked: v.number(), mediaTotal: v.number(),
  textScore: v.optional(v.number()),
  strongest: v.optional(v.object({
    index: v.number(), second: v.optional(v.number()), explicit: v.number(), suggestive: v.number(),
  })),
});

export function reportPriority(severity: number, suggestive = 0) {
  if (severity >= 0.8) return 2;
  return severity >= 0.5 || suggestive >= 0.75 ? 1 : 0;
}
