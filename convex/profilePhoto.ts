"use node";

import { v } from "convex/values";
import sharp from "sharp";
import { internalAction } from "./_generated/server";

export const processPhoto = internalAction({
  args: { sourceId: v.id("_storage") },
  handler: async (ctx, { sourceId }) => {
    const source = await ctx.storage.get(sourceId);
    if (!source) return null;

    let result: Buffer<ArrayBufferLike>;
    try {
      const photo = sharp(await source.arrayBuffer(), { limitInputPixels: 40_000_000 });
      const { format, compression } = await photo.metadata();
      if (!(format === "jpeg" || format === "png" || format === "webp" || format === "gif" ||
        (format === "heif" && compression === "av1"))) return null;
      result = await photo.rotate().resize(512, 512, { fit: "cover" }).webp({ quality: 84 }).toBuffer();
    } catch {
      return null;
    }

    return await ctx.storage.store(new Blob([new Uint8Array(result)], { type: "image/webp" }));
  },
});
