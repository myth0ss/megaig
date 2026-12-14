import { PROFILE_PHOTO_MAX_BYTES, PROFILE_PHOTO_MAX_MB } from "../constants/profile-photo";
import { internal } from "./_generated/api";
import { Id } from "./_generated/dataModel";
import { httpAction } from "./_generated/server";
import { readUpload } from "./uploadBody";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "OPTIONS, POST",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
};

function reply(status: number, error?: string) {
  return new Response(error ? JSON.stringify({ error }) : null, { status, headers });
}

export const profilePhotoPreflight = httpAction(async () => reply(204));

export const uploadProfilePhoto = httpAction(async (ctx, request): Promise<Response> => {
  if (!(await ctx.auth.getUserIdentity())) return reply(401, "Please sign in again.");
  if (!request.body) return reply(400, "Choose a photo to upload.");
  const tooLarge = () => reply(413, `Choose a photo up to ${PROFILE_PHOTO_MAX_MB} MB.`);
  if (Number(request.headers.get("Content-Length")) > PROFILE_PHOTO_MAX_BYTES) return tooLarge();

  let sourceId: Id<"_storage"> | undefined;
  let photoId: Id<"_storage"> | null = null;
  let committed = false;
  try {
    const source = await readUpload(request.body, "application/octet-stream", PROFILE_PHOTO_MAX_BYTES);
    if (!source) return tooLarge();
    if (!source.size) return reply(400, "The selected photo is empty.");

    sourceId = await ctx.storage.store(source);
    photoId = await ctx.runAction(internal.profilePhoto.processPhoto, { sourceId });
    if (!photoId) return reply(415, "Choose a readable JPEG, PNG, WebP, GIF or AVIF photo.");

    await ctx.runMutation(internal.users.setProfilePhoto, { storageId: photoId });
    committed = true;
    return reply(204);
  } catch (error) {
    console.warn("Profile photo upload failed", error instanceof Error ? error.name : "Unknown error");
    return reply(500, "Could not save your profile photo. Try again.");
  } finally {
    const unused = [sourceId, !committed ? photoId : null].filter((id) => id != null);
    for (const id of unused) await ctx.storage.delete(id).catch(() => console.warn("Could not clean up a profile photo upload."));
  }
});
