import { acquireMedia, setMediaCacheOwner } from "./chatMediaCache";
import { afterEach, expect, jest, test } from "@jest/globals";

const key = (userId = "account-a", messageId = "message-a") => ({
  userId, siteUrl: "https://example.convex.site", messageId, kind: "image" as const, contentType: "image/jpeg",
});

afterEach(() => setMediaCacheOwner(null));

test("coalesces concurrent requests and reuses the released media", async () => {
  setMediaCacheOwner("account-a");
  let complete!: (value: { uri: string; bytes: number; dispose: () => void }) => void;
  const load = jest.fn(() => new Promise<{ uri: string; bytes: number; dispose: () => void }>((resolve) => { complete = resolve; }));
  const first = acquireMedia(key(), load, new AbortController().signal);
  const second = acquireMedia(key(), load, new AbortController().signal);
  await Promise.resolve();
  expect(load).toHaveBeenCalledTimes(1);
  const dispose = jest.fn();
  complete({ uri: "blob:media", bytes: 100, dispose });
  const [a, b] = await Promise.all([first, second]);
  expect(a.uri).toBe(b.uri);
  a.release();
  b.release();
  const again = await acquireMedia(key(), load, new AbortController().signal);
  expect(load).toHaveBeenCalledTimes(1);
  again.release();
  setMediaCacheOwner(null);
  expect(dispose).toHaveBeenCalledTimes(1);
});

test("evicts the least recently used idle media above 24 MiB", async () => {
  setMediaCacheOwner("account-a");
  const disposed = [jest.fn(), jest.fn(), jest.fn()];
  for (let i = 0; i < 3; i++) {
    const item = await acquireMedia(key("account-a", `message-${i}`), async () => ({
      uri: `blob:${i}`, bytes: 10 * 1024 * 1024, dispose: disposed[i],
    }), new AbortController().signal);
    item.release();
  }
  expect(disposed[0]).toHaveBeenCalledTimes(1);
  expect(disposed[1]).not.toHaveBeenCalled();
  expect(disposed[2]).not.toHaveBeenCalled();
});

test("does not retain a failed request and allows retry", async () => {
  setMediaCacheOwner("account-a");
  let attempts = 0;
  const load = jest.fn(async () => {
    if (++attempts === 1) throw new Error("network");
    return { uri: "blob:retry", bytes: 100, dispose: jest.fn() };
  });
  await expect(acquireMedia(key(), load, new AbortController().signal)).rejects.toThrow("network");
  const item = await acquireMedia(key(), load, new AbortController().signal);
  expect(load).toHaveBeenCalledTimes(2);
  item.release();
});

test("clears an old account and disposes a late completion", async () => {
  setMediaCacheOwner("account-a");
  let complete!: (value: { uri: string; bytes: number; dispose: () => void }) => void;
  const first = acquireMedia(key(), () => new Promise((resolve) => { complete = resolve; }), new AbortController().signal);
  await Promise.resolve();
  setMediaCacheOwner("account-b");
  const dispose = jest.fn();
  complete({ uri: "blob:old", bytes: 100, dispose });
  await expect(first).rejects.toMatchObject({ name: "AbortError" });
  expect(dispose).toHaveBeenCalledTimes(1);
  await expect(acquireMedia(key(), async () => ({ uri: "blob:old", bytes: 100, dispose }), new AbortController().signal))
    .rejects.toMatchObject({ name: "AbortError" });
});

test("aborting one waiter keeps the other request alive", async () => {
  setMediaCacheOwner("account-a");
  let complete!: (value: { uri: string; bytes: number; dispose: () => void }) => void;
  let sharedSignal!: AbortSignal;
  const load = jest.fn((signal: AbortSignal) => {
    sharedSignal = signal;
    return new Promise<{ uri: string; bytes: number; dispose: () => void }>((resolve) => { complete = resolve; });
  });
  const firstController = new AbortController();
  const first = acquireMedia(key(), load, firstController.signal);
  const second = acquireMedia(key(), load, new AbortController().signal);
  await Promise.resolve();
  firstController.abort();
  await expect(first).rejects.toMatchObject({ name: "AbortError" });
  expect(sharedSignal.aborted).toBe(false);
  complete({ uri: "blob:shared", bytes: 100, dispose: jest.fn() });
  const item = await second;
  expect(load).toHaveBeenCalledTimes(1);
  item.release();
});

test("aborting every waiter cancels the shared request", async () => {
  setMediaCacheOwner("account-a");
  let sharedSignal!: AbortSignal;
  const load = jest.fn((signal: AbortSignal) => {
    sharedSignal = signal;
    return new Promise<{ uri: string; bytes: number; dispose: () => void }>(() => {});
  });
  const a = new AbortController();
  const b = new AbortController();
  const first = acquireMedia(key(), load, a.signal);
  const second = acquireMedia(key(), load, b.signal);
  await Promise.resolve();
  a.abort();
  expect(sharedSignal.aborted).toBe(false);
  b.abort();
  expect(sharedSignal.aborted).toBe(true);
  await expect(first).rejects.toMatchObject({ name: "AbortError" });
  await expect(second).rejects.toMatchObject({ name: "AbortError" });
});

test("keeps an active URI until its final lease is released after sign-out", async () => {
  setMediaCacheOwner("account-a");
  const dispose = jest.fn();
  const item = await acquireMedia(key(), async () => ({ uri: "blob:active", bytes: 100, dispose }), new AbortController().signal);
  setMediaCacheOwner(null);
  expect(dispose).not.toHaveBeenCalled();
  item.release();
  item.release();
  expect(dispose).toHaveBeenCalledTimes(1);
});
