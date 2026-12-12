import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, rename, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline as writeStream } from "node:stream/promises";
import { Tokenizer } from "@huggingface/tokenizers";
import { tensor3d } from "@tensorflow/tfjs";
import { load, NSFWJS } from "nsfwjs/core";
import { MobileNetV2Model } from "nsfwjs/models/mobilenet_v2";
import { env, InferenceSession, Tensor } from "onnxruntime-web";
import sharp from "sharp";

const TEXT_MODEL = "dangvansam/vietnamese-toxicity";
const TEXT_REVISION = "bac60f3e162d3a06003bf561a9f8365982ccc67a";
const TEXT_FILES = [
  { name: "tokenizer_config.json", size: 1230 },
  { name: "tokenizer.json", size: 1802897, digest: "3feb78081252fc85422f95a0a0284b6a03cc3522d0dbbcb2c86f2c15c3e5f0c8" },
  { name: "model.onnx", size: 98385294, digest: "c6b21c36d89d4a3a9b295a06062a22a9605f942446d50a27d5cfee73b97db01a" },
] as const;
const FRAME_FRACTIONS = [0, 0.25, 0.5, 0.75, 0.95];
const MAX_MEDIA_BYTES = 15 * 1024 * 1024;

env.wasm.numThreads = 1;

let textModel: Promise<{ tokenizer: Tokenizer; session: InferenceSession }> | undefined;
let imageModel: Promise<NSFWJS> | undefined;

async function loadTextModel() {
  const directory = join(tmpdir(), "megaig-models", TEXT_REVISION);
  await mkdir(directory, { recursive: true });
  for (const file of TEXT_FILES) await downloadModelFile(directory, file);
  const tokenizer = new Tokenizer(
    JSON.parse(await readFile(join(directory, "tokenizer.json"), "utf8")),
    JSON.parse(await readFile(join(directory, "tokenizer_config.json"), "utf8")),
  );
  const session = await InferenceSession.create(await readFile(join(directory, "model.onnx")), {
    executionProviders: ["wasm"],
  });
  return { tokenizer, session };
}

async function downloadModelFile(directory: string, file: { name: string; size: number; digest?: string }) {
  const destination = join(directory, file.name);
  if ((await stat(destination).catch(() => null))?.size === file.size) return;
  const source = `https://huggingface.co/${TEXT_MODEL}/resolve/${TEXT_REVISION}/${file.name}?download=true`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const temporary = join(directory, `${file.name}.${randomUUID()}.part`);
    try {
      const response = await fetch(source, { signal: AbortSignal.timeout(100_000) });
      if (!response.ok || !response.body) throw new Error(`Model file unavailable (${response.status}).`);
      await writeStream(verifiedArtifact(response.body, file), createWriteStream(temporary));
      await rename(temporary, destination);
      return;
    } catch (error) {
      await rm(temporary, { force: true });
      if (attempt === 2) throw error;
    }
  }
}

async function* verifiedArtifact(stream: ReadableStream<Uint8Array>, file: { size: number; digest?: string }) {
  const reader = stream.getReader();
  const hash = createHash("sha256");
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > file.size) throw new Error("Unexpected model file size.");
      if (file.digest) hash.update(value);
      yield value;
    }
  } finally {
    reader.releaseLock();
  }
  if (length !== file.size || (file.digest && hash.digest("hex") !== file.digest)) throw new Error("Incomplete or invalid model file.");
}

export async function classifyCaption(caption: string) {
  const { tokenizer, session } = await (textModel ??= loadTextModel().catch((error) => {
    textModel = undefined;
    throw error;
  }));
  let score = 0;
  const { ids } = tokenizer.encode(caption, { add_special_tokens: true });
  // Keep the model's start and end tokens around each overlapping window.
  const body = ids.slice(1, -1);
  const windowSize = 510;
  for (let start = 0; ; start += windowSize - 48) {
    const chunk = [ids[0], ...body.slice(start, start + windowSize), ids[ids.length - 1]];
    const shape = [1, chunk.length];
    const inputIds = new Tensor("int64", BigInt64Array.from(chunk, BigInt), shape);
    const attentionMask = new Tensor("int64", new BigInt64Array(chunk.length).fill(1n), shape);
    const { logits } = await session.run({ input_ids: inputIds, attention_mask: attentionMask });
    const logit = Number(logits.data[0]);
    if (!Number.isFinite(logit)) throw new Error("Unexpected toxicity model output.");
    score = Math.max(score, 1 / (1 + Math.exp(-logit)));
    if (start + windowSize >= body.length) return score;
  }
}

export async function classifyImage(bytes: Buffer) {
  const classifier = await (imageModel ??= load("MobileNetV2", { modelDefinitions: [MobileNetV2Model] }).catch((error) => {
    imageModel = undefined;
    throw error;
  }));
  const size = 224;
  const rgb = await sharp(bytes, { limitInputPixels: 36_000_000 })
    .rotate().resize(size, size, { fit: "fill" }).toColourspace("srgb").removeAlpha().raw().toBuffer();
  const pixels = tensor3d(rgb, [size, size, 3], "int32");
  try {
    const scores = new Map((await classifier.classify(pixels, 5)).map(({ className, probability }) => [className, probability]));
    const explicit = (scores.get("Porn") ?? 0) + (scores.get("Hentai") ?? 0);
    return { explicit: Math.min(1, explicit), suggestive: scores.get("Sexy") ?? 0 };
  } finally {
    pixels.dispose();
  }
}

export async function downloadImage(url: string) {
  const source = new URL(url);
  if (source.protocol !== "https:" || source.username || source.password) throw new Error("Unsupported media source.");
  const response = await fetch(source, { redirect: "error", signal: AbortSignal.timeout(12_000) });
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > MAX_MEDIA_BYTES) {
    throw new Error("Could not read the media for moderation.");
  }
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_MEDIA_BYTES) {
        await reader.cancel();
        throw new Error("Media exceeds the inference download limit.");
      }
      chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, length);
}

export function cloudinaryFrames(thumbnailUrl: string, duration: number) {
  const source = new URL(thumbnailUrl);
  const match = /^\/([\w-]+)\/video\/upload\/[^/]+\/(v\d+\/[\w/-]+)\.jpg$/.exec(source.pathname);
  if (source.origin !== "https://res.cloudinary.com" || !match || !Number.isFinite(duration) || duration <= 0) {
    throw new Error("Unsupported video source.");
  }
  const [, cloudName, asset] = match;
  const seconds = [...new Set(FRAME_FRACTIONS.map((fraction) => Number((duration * fraction).toFixed(2))))];
  return seconds.map((second) => ({
    second, url: `https://res.cloudinary.com/${cloudName}/video/upload/so_${second.toFixed(2)},c_limit,w_384/${asset}.jpg`,
  }));
}
