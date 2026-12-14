"use node";

import { createHmac } from "node:crypto";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";

const CREDENTIAL_TTL = 7200;
type IceServer = { urls: string[]; username?: string; credential?: string };

export const configuration = action({
  args: { callId: v.id("videoCalls"), device: v.string() },
  handler: async (ctx, args): Promise<{ iceServers: IceServer[]; relayAvailable: boolean }> => {
    const userId = await ctx.runQuery(internal.videoCalls.authorizeMedia, args);
    const iceServers: IceServer[] = [{ urls: ["stun:stun.cloudflare.com:3478"] }];
    const urls = (process.env.VIDEO_CALL_TURN_URLS ?? "").split(",").map((url) => url.trim()).filter(Boolean);
    const sharedSecret = process.env.VIDEO_CALL_TURN_SECRET;
    if (urls.length && sharedSecret && urls.every((url) => /^turns?:[^\s]+$/i.test(url))) {
      const username = `${Math.floor(Date.now() / 1000) + CREDENTIAL_TTL}:${userId}`;
      iceServers.push({ urls, username, credential: createHmac("sha1", sharedSecret).update(username).digest("base64") });
    }

    const keyId = process.env.VIDEO_CALL_CLOUDFLARE_KEY_ID;
    const token = process.env.VIDEO_CALL_CLOUDFLARE_API_TOKEN;
    if (!sharedSecret && keyId && /^[a-z0-9]+$/i.test(keyId) && token) {
      try {
        const response = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`, {
          method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ ttl: CREDENTIAL_TTL }), signal: AbortSignal.timeout(5000), redirect: "error",
        });
        if (!response.ok) throw new Error(`TURN credentials unavailable (${response.status}).`);
        const result = await response.json();
        for (const server of result.iceServers ?? []) {
          const turnUrls = (typeof server.urls === "string" ? [server.urls] : server.urls ?? []).filter((url: unknown) =>
            typeof url === "string" && /^turns?:[^\s]+$/i.test(url) && !/:53(?:\?|$)/.test(url));
          if (turnUrls.length && typeof server.username === "string" && typeof server.credential === "string") {
            iceServers.push({ urls: turnUrls, username: server.username, credential: server.credential });
          }
        }
      } catch (error) {
        console.warn("Could not issue cloud TURN credentials", error instanceof Error ? error.name : "Unknown error");
      }
    }

    return { iceServers, relayAvailable: iceServers.length > 1 };
  },
});
