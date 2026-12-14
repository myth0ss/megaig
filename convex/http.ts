import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { Webhook } from "svix";
import { api, internal } from "./_generated/api";
import { STORY_IMAGE_TYPES, STORY_MAX_BYTES, STORY_UPLOAD_PATH } from "../constants/story-upload";
import { DIRECT_MEDIA_LIMIT, DIRECT_MEDIA_PATH, directMediaType } from "../constants/messages";
import { SHORT_VIDEO_UPLOAD_PATH } from "../constants/short-videos";
import { shortVideoCorsHeaders, uploadShortVideo } from "./shortVideoUpload";
import { PROFILE_PHOTO_PATH } from "../constants/profile-photo";
import { profilePhotoPreflight, uploadProfilePhoto } from "./profilePhotoUpload";

const http = httpRouter();

http.route({
  path: SHORT_VIDEO_UPLOAD_PATH,
  method: "OPTIONS",
  handler: httpAction(async () => new Response(null, { status: 204, headers: shortVideoCorsHeaders })),
});

http.route({ path: SHORT_VIDEO_UPLOAD_PATH, method: "POST", handler: uploadShortVideo });
http.route({ path: PROFILE_PHOTO_PATH, method: "OPTIONS", handler: profilePhotoPreflight });
http.route({ path: PROFILE_PHOTO_PATH, method: "POST", handler: uploadProfilePhoto });

// 1- we need to make sure that the webhook event is coming from Clerk
// 2- if so, we will listen for the "user.created" event
// 3- we will save the user to the database

http.route({
  path: "/clerk-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const webhookSecret = process.env.CLERK_WEBHOOK_SECRET;
    if (!webhookSecret) {
      throw new Error("Missing CLERK_WEBHOOK_SECRET environment variable");
    }

    // check headers
    const svix_id = request.headers.get("svix-id");
    const svix_signature = request.headers.get("svix-signature");
    const svix_timestamp = request.headers.get("svix-timestamp");

    if (!svix_id || !svix_signature || !svix_timestamp) {
      return new Response("Error occurred -- no svix headers", {
        status: 400,
      });
    }

    const payload = await request.json();
    const body = JSON.stringify(payload);

    const wh = new Webhook(webhookSecret);
    let evt: any;

    // verify webhook
    try {
      evt = wh.verify(body, {
        "svix-id": svix_id,
        "svix-timestamp": svix_timestamp,
        "svix-signature": svix_signature,
      }) as any;
    } catch (err) {
      console.error("Error verifying webhook:", err);
      return new Response("Error occurred", { status: 400 });
    }

    const eventType = evt.type;

    if (eventType === "user.created" ||
  eventType === "user.updated") {
      const { id, email_addresses, first_name, last_name, image_url } = evt.data;

      const email = email_addresses[0].email_address;
      const name = `${first_name || ""} ${last_name || ""}`.trim();

      try {
        await ctx.runMutation(api.users.createUser, {
          email,
          fullname: name,
          image: image_url,
          clerkId: id,
          username: email.split("@")[0],
        });
      } catch (error) {
        console.log("Error creating user:", error);
        return new Response("Error creating user", { status: 500 });
      }
    }

    return new Response("Webhook processed successfully", { status: 200 });
  }),
});

const storyCorsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "OPTIONS, POST",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Cache-Control": "no-store",
};

http.route({
  path: STORY_UPLOAD_PATH,
  method: "OPTIONS",
  handler: httpAction(async () => new Response(null, { status: 204, headers: storyCorsHeaders })),
});

http.route({
  path: STORY_UPLOAD_PATH,
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const reply = (status: number, error?: string) => new Response(
      error ? JSON.stringify({ error }) : null,
      { status, headers: { ...storyCorsHeaders, "Content-Type": "application/json" } },
    );

    if (!(await ctx.auth.getUserIdentity())) return reply(401, "Please sign in again.");

    const type = request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
    if (!type || !STORY_IMAGE_TYPES.includes(type)) {
      return reply(415, "Choose a JPEG, PNG, WebP, GIF or AVIF image.");
    }
    if (Number(request.headers.get("Content-Length")) > STORY_MAX_BYTES) {
      return reply(413, "Choose an image smaller than 10 MB.");
    }

    const image = await request.blob();
    if (!image.size) return reply(400, "The selected image is empty.");
    if (image.size > STORY_MAX_BYTES) return reply(413, "Choose an image smaller than 10 MB.");

    const storageId = await ctx.storage.store(image);
    try {
      await ctx.runMutation(internal.stories.publish, { storageId });
      return reply(201);
    } catch (error) {
      await ctx.storage.delete(storageId);
      console.error("Could not publish story", error);
      return reply(500, "Could not publish your story. Please try again.");
    }
  }),
});

const dmHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "OPTIONS, GET, POST",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

function dmReply(status: number, error?: string) {
  return new Response(error ? JSON.stringify({ error }) : null, {
    status, headers: { ...dmHeaders, "Content-Type": "application/json" },
  });
}

http.route({
  path: DIRECT_MEDIA_PATH,
  method: "OPTIONS",
  handler: httpAction(async () => dmReply(204)),
});

http.route({
  path: DIRECT_MEDIA_PATH,
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    if (!(await ctx.auth.getUserIdentity())) return dmReply(401, "Please sign in again.");
    const { searchParams } = new URL(request.url);
    const recipientId = searchParams.get("recipient") ?? "";
    const requestId = searchParams.get("request") ?? "";
    if (!recipientId || recipientId.length > 64 || !requestId || requestId.length > 64) {
      return dmReply(400, "Invalid attachment request.");
    }

    const contentType = request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() ?? "";
    const media = directMediaType(contentType);
    if (!media) return dmReply(415, "Attachment format not supported.");
    const limit = DIRECT_MEDIA_LIMIT[media.kind];
    if (Number(request.headers.get("Content-Length")) > limit) return dmReply(413, "Attachment is too large.");

    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength) return dmReply(400, "The attachment is empty.");
    if (bytes.byteLength > limit) return dmReply(413, "Attachment is too large.");

    const storageId = await ctx.storage.store(new Blob([bytes], { type: contentType }));
    let result;
    try {
      result = await ctx.runMutation(internal.directMessages.sendAttachment, { recipientId, requestId, storageId, contentType });
    } catch {
      await ctx.storage.delete(storageId);
      return dmReply(400, "Could not send the attachment. Try again.");
    }
    if (result.reused) await ctx.storage.delete(storageId);
    return dmReply(201);
  }),
});

http.route({
  path: DIRECT_MEDIA_PATH,
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    if (!(await ctx.auth.getUserIdentity())) return dmReply(401, "Please sign in again.");
    const messageId = new URL(request.url).searchParams.get("message") ?? "";
    if (!messageId || messageId.length > 64) return dmReply(404);
    const attachment = await ctx.runQuery(internal.directMessages.getAttachment, { messageId });
    if (!attachment) return dmReply(404);
    const file = await ctx.storage.get(attachment.storageId);
    if (!file) return dmReply(404);
    if (!file.size) return dmReply(404);
    return new Response(await file.arrayBuffer(), { headers: { ...dmHeaders, "Content-Type": attachment.contentType } });
  }),
});

export default http;
