export const SHORT_VIDEO_UPLOAD_PATH = "/short-video-upload";
export const SHORT_VIDEO_CAPTION_HEADER = "X-MegaIG-Video-Caption";
export const SHORT_VIDEO_MAX_SECONDS = 60;
export const SHORT_VIDEO_MAX_MB = 15;
export const SHORT_VIDEO_MAX_BYTES = SHORT_VIDEO_MAX_MB * 1024 * 1024;
export const SHORT_VIDEO_CAPTION_MAX_LENGTH = 280;
export const SHORT_VIDEO_COMMENT_MAX_LENGTH = 1000;

const videoExtensions: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};

export function shortVideoExtension(contentType: string) {
  return Object.prototype.hasOwnProperty.call(videoExtensions, contentType) ? videoExtensions[contentType] : undefined;
}
