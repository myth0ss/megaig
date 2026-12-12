import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";

const publicIdPattern = /^megaig\/shorts\/[a-f0-9-]{36}$/i;

export function shortVideoPublicId(videoUrl: string, cloud: string) {
  let url: URL;
  try { url = new URL(videoUrl); } catch { return null; }
  const prefix = `/${cloud}/video/upload/`;
  if (url.origin !== "https://res.cloudinary.com" || !url.pathname.startsWith(prefix)) return null;
  return url.pathname.slice(prefix.length).match(/^(?:[^/]+\/)?v\d+\/(megaig\/shorts\/[a-f0-9-]{36})\.mp4$/i)?.[1] ?? null;
}

export async function destroyShortVideo(cloud: string, key: string, secret: string, publicId: string) {
  if (!/^[\w-]+$/.test(cloud) || !publicIdPattern.test(publicId)) throw new Error("Invalid short video asset.");
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signed = `invalidate=true&public_id=${publicId}&timestamp=${timestamp}${secret}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(signed));
  const signature = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/video/destroy`, {
    method: "POST", body: new URLSearchParams({ public_id: publicId, invalidate: "true", timestamp, api_key: key, signature }),
    redirect: "error", signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Cloudinary returned HTTP ${response.status}.`);
  const { result } = await response.json();
  if (result !== "ok" && result !== "not found") throw new Error("Cloudinary did not remove the video.");
}

export const remove = internalAction({
  args: { videoUrl: v.string(), attempt: v.number() },
  handler: async (ctx, { videoUrl, attempt }) => {
    const cloud = process.env.CLOUDINARY_CLOUD_NAME;
    const key = process.env.CLOUDINARY_API_KEY;
    const secret = process.env.CLOUDINARY_API_SECRET;
    try {
      if (!cloud || !key || !secret) throw new Error("Cloudinary is not configured.");
      const publicId = shortVideoPublicId(videoUrl, cloud);
      if (!publicId) return;
      await destroyShortVideo(cloud, key, secret, publicId);
    } catch (error) {
      if (attempt < 3) await ctx.scheduler.runAfter(30_000 * (2 ** attempt), internal.shortVideoAssets.remove, { videoUrl, attempt: attempt + 1 });
      else console.error("Could not remove short video asset from Cloudinary", error instanceof Error ? error.name : "Unknown error");
    }
  },
});
