import {
  SHORT_VIDEO_CAPTION_MAX_LENGTH,
  SHORT_VIDEO_CAPTION_HEADER,
  SHORT_VIDEO_MAX_BYTES,
  SHORT_VIDEO_MAX_MB,
  SHORT_VIDEO_MAX_SECONDS,
  shortVideoExtension,
} from "../constants/short-videos";
import { ConvexError } from "convex/values";
import { internal } from "./_generated/api";
import { Id } from "./_generated/dataModel";
import { httpAction } from "./_generated/server";
import { destroyShortVideo } from "./shortVideoAssets";
import { readUpload } from "./uploadBody";

export const shortVideoCorsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "OPTIONS, POST",
  "Access-Control-Allow-Headers": `Authorization, Content-Type, ${SHORT_VIDEO_CAPTION_HEADER}`,
  "Cache-Control": "no-store",
};

function reply(status: number, data: { id: string } | { error: string }) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...shortVideoCorsHeaders, "Content-Type": "application/json" },
  });
}

export const uploadShortVideo = httpAction(async (ctx, request): Promise<Response> => {
  if (!(await ctx.auth.getUserIdentity())) return reply(401, { error: "Please sign in again." });

  const { searchParams } = new URL(request.url);
  const requestId = searchParams.get("request") ?? "";
  let caption: string;
  try {
    const encodedCaption = request.headers.get(SHORT_VIDEO_CAPTION_HEADER) ?? "";
    if (encodedCaption.length > SHORT_VIDEO_CAPTION_MAX_LENGTH * 9) {
      return reply(400, { error: "Invalid video request." });
    }
    caption = decodeURIComponent(encodedCaption).trim();
  } catch {
    return reply(400, { error: "Invalid video request." });
  }
  const target = searchParams.get("video");
  const version = searchParams.get("revision");
  if (!/^[\da-f-]{36}$/i.test(requestId) || caption.length > SHORT_VIDEO_CAPTION_MAX_LENGTH) {
    return reply(400, { error: "Invalid video request." });
  }

  let replacement: { id: Id<"shortVideos">; revision: number } | undefined;
  try {
    if (target !== null) {
      const revision = Number(version);
      if (!target || target.length > 64 || !version || !/^\d+$/.test(version) || !Number.isSafeInteger(revision)) {
        return reply(400, { error: "Invalid video revision." });
      }
      const current = await ctx.runQuery(internal.shortVideos.checkReplacement, { videoId: target, requestId, revision });
      if (current.reused) return reply(200, { id: current.id });
      replacement = { id: current.id, revision };
    } else {
      const existing = await ctx.runQuery(internal.shortVideos.existingUpload, { requestId });
      if (existing) return reply(200, { id: existing });
    }
  } catch (error) {
    return reply(403, { error: error instanceof ConvexError && typeof error.data === "string" ? error.data : "Your profile is unavailable. Sign in again and retry." });
  }

  const type = request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() ?? "";
  const extension = shortVideoExtension(type);
  if (!extension) return reply(415, { error: "Choose an MP4, MOV or WebM video." });
  if (!request.body) return reply(400, { error: "Choose a video to upload." });

  const tooLarge = () => reply(413, { error: `Choose a video up to ${SHORT_VIDEO_MAX_MB} MB.` });
  if (Number(request.headers.get("Content-Length")) > SHORT_VIDEO_MAX_BYTES) return tooLarge();

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const key = process.env.CLOUDINARY_API_KEY;
  const secret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !/^[\w-]+$/.test(cloudName) || !key || !secret) {
    return reply(503, { error: "Video uploads are unavailable on this server." });
  }

  const publicId = `megaig/shorts/${crypto.randomUUID()}`;
  const cloudinaryApi = `https://api.cloudinary.com/v1_1/${cloudName}/video`;
  const authorization = `Basic ${btoa(`${key}:${secret}`)}`;
  let uploaded = false;
  let keepAsset = false;

  try {
    const video = await readUpload(request.body, type, SHORT_VIDEO_MAX_BYTES);
    if (!video) return tooLarge();
    if (!video.size) return reply(400, { error: "The selected video is empty." });

    const form = new FormData();
    form.append("file", video, `video.${extension}`);
    form.append("public_id", publicId);
    form.append("allowed_formats", "mp4,mov,webm");
    form.append("overwrite", "false");
    const response = await fetch(`${cloudinaryApi}/upload`, {
      method: "POST",
      headers: { Authorization: authorization },
      body: form,
      redirect: "error",
    });
    if (!response.ok) {
      console.error("Cloudinary video upload failed", response.status);
      if (response.status === 400 || response.status === 415) {
        return reply(415, { error: "Could not read this video. Choose an MP4, MOV or WebM file." });
      }
      return reply(502, { error: "Could not upload your video. Please try again." });
    }
    uploaded = true;

    const asset = await response.json();
    if (asset.public_id !== publicId || asset.resource_type !== "video" || !asset.width || !asset.height ||
        typeof asset.duration !== "number" || !Number.isFinite(asset.duration) || asset.duration <= 0) {
      return reply(415, { error: "The selected file does not contain a playable video." });
    }
    if (asset.duration > SHORT_VIDEO_MAX_SECONDS) {
      return reply(422, { error: `Choose a video up to ${SHORT_VIDEO_MAX_SECONDS} seconds long.` });
    }

    const delivery = new URL(asset.secure_url);
    const prefix = `/${cloudName}/video/upload/`;
    if (delivery.origin !== "https://res.cloudinary.com" || !delivery.pathname.startsWith(prefix)) {
      throw new Error("Unexpected Cloudinary delivery URL.");
    }
    const versionedPath = delivery.pathname.slice(prefix.length).replace(/\.[^/.]+$/, "");
    const baseUrl = delivery.origin + prefix;
    const result = await ctx.runMutation(internal.shortVideos.publish, {
      requestId,
      caption,
      videoUrl: `${baseUrl}f_mp4,vc_h264,ac_aac,q_auto/${versionedPath}.mp4`,
      thumbnailUrl: `${baseUrl}so_0,c_limit,w_600/${versionedPath}.jpg`,
      duration: asset.duration,
      ...(replacement && { replacement }),
    });
    keepAsset = !result.reused;
    return reply(result.reused ? 200 : 201, { id: result.id });
  } catch (error) {
    if (error instanceof ConvexError && typeof error.data === "string") return reply(409, { error: error.data });
    console.error("Could not publish short video", error instanceof Error ? error.name : "Unknown error");
    return reply(502, { error: "Could not publish your video. Please try again." });
  } finally {
    if (uploaded && !keepAsset) {
      try {
        await destroyShortVideo(cloudName, key, secret, publicId);
      } catch {
        console.error("Cloudinary video cleanup failed", publicId);
        await ctx.scheduler.runAfter(30_000, internal.shortVideoAssets.remove, {
          videoUrl: `https://res.cloudinary.com/${cloudName}/video/upload/v1/${publicId}.mp4`, attempt: 1,
        });
      }
    }
  }
});
