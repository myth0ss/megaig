export const DIRECT_MESSAGE_MAX_LENGTH = 2000;
export const DIRECT_MEDIA_PATH = "/dm/media";
export const DIRECT_VOICE_SECONDS = 60;
export const DIRECT_MEDIA_LIMIT = { image: 8 * 1024 * 1024, audio: 3 * 1024 * 1024 };
export const DIRECT_MEDIA_TYPES = {
  "image/jpeg": { kind: "image", extension: "jpg" },
  "image/png": { kind: "image", extension: "png" },
  "image/webp": { kind: "image", extension: "webp" },
  "image/gif": { kind: "image", extension: "gif" },
  "image/avif": { kind: "image", extension: "avif" },
  "audio/mp4": { kind: "audio", extension: "m4a" },
  "audio/m4a": { kind: "audio", extension: "m4a" },
  "audio/webm": { kind: "audio", extension: "webm" },
  "audio/ogg": { kind: "audio", extension: "ogg" },
  "audio/wav": { kind: "audio", extension: "wav" },
} as const;

export function directMediaType(contentType: string) {
  return Object.prototype.hasOwnProperty.call(DIRECT_MEDIA_TYPES, contentType)
    ? DIRECT_MEDIA_TYPES[contentType as keyof typeof DIRECT_MEDIA_TYPES]
    : undefined;
}
