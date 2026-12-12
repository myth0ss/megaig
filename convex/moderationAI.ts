"use node";

import { Infer, v } from "convex/values";
import { classifyCaption, classifyImage, cloudinaryFrames, downloadImage } from "../server/moderationModels";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { reportPriority, scanSummary } from "./moderationTypes";

function sampleRank({ explicit, suggestive }: { explicit: number; suggestive: number }) {
  return reportPriority(explicit, suggestive) + Math.max(explicit, suggestive * 0.65);
}

export const scan = internalAction({
  args: { caseId: v.id("moderationCases"), revision: v.number() },
  handler: async (ctx, args): Promise<void> => {
    const source = await ctx.runQuery(internal.moderation.scanSource, args);
    const summary: Infer<typeof scanSummary> = { mediaChecked: 0, mediaTotal: 0 };
    if (!source) {
      await ctx.runMutation(internal.moderation.finishScan, { ...args, state: "failed", summary });
      return;
    }

    let samples: { url: string | null; second?: number }[] = [];
    let mediaError = false;
    try {
      samples = source.kind === "post" ? source.images.map((url) => ({ url })) : cloudinaryFrames(source.thumbnailUrl, source.duration);
      summary.mediaTotal = samples.length;
    } catch {
      mediaError = true;
      console.warn("Moderation could not prepare video samples.");
    }
    for (const [index, sample] of samples.entries()) {
      if (!sample.url) continue;
      try {
        const result = await classifyImage(await downloadImage(sample.url));
        const previous = summary.strongest;
        if (!previous || sampleRank(result) > sampleRank(previous)) {
          summary.strongest = { ...result, index: index + 1, second: sample.second };
        }
        summary.mediaChecked++;
      } catch (error) {
        console.warn("Moderation could not analyze a media sample.", error instanceof Error ? error.name : "Unknown error");
      }
    }

    const caption = source.caption.trim();
    if (caption) {
      try {
        summary.textScore = await classifyCaption(caption);
      } catch (error) {
        console.warn("Moderation could not analyze the caption.", error instanceof Error ? error.name : "Unknown error");
      }
    }
    const hasResult = summary.mediaChecked > 0 || summary.textScore !== undefined;
    const incomplete = mediaError || summary.mediaChecked !== summary.mediaTotal || Boolean(caption && summary.textScore === undefined);
    await ctx.runMutation(internal.moderation.finishScan, { ...args, state: !hasResult ? "failed" : incomplete ? "partial" : "ready", summary });
  },
});
