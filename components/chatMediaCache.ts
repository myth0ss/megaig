type MediaKind = "image" | "audio";

export type MediaCacheKey = {
  userId: string;
  siteUrl: string;
  messageId: string;
  kind: MediaKind;
  contentType: string;
};

export type LoadedMedia = { uri: string; bytes: number; dispose: () => void };
export type MediaLease = { uri: string; release: () => void };

type Entry = LoadedMedia & { key: string; references: number; evicted: boolean };
type Pending = {
  controller: AbortController;
  generation: number;
  waiters: number;
  completed?: Entry;
  promise: Promise<Entry>;
};

const IDLE_LIMIT = 24 * 1024 * 1024;
const entries = new Map<string, Entry>();
const pending = new Map<string, Pending>();
let owner: string | null = null;
let generation = 0;
let idleBytes = 0;
let getCount = 0;

const devLog = (event: string, details?: Record<string, number>) => {
  if (process.env.NODE_ENV === "development") console.debug("[DM media]", { event, ...details });
};

const cacheKey = ({ userId, siteUrl, messageId, kind, contentType }: MediaCacheKey) =>
  JSON.stringify([userId, siteUrl, messageId, kind, contentType]);

const dispose = (entry: Entry) => {
  try { entry.dispose(); } catch { /* A temporary file may already have been removed by the OS. */ }
};

function evict(entry: Entry) {
  if (entry.evicted) return;
  entry.evicted = true;
  if (entries.get(entry.key) === entry) entries.delete(entry.key);
  if (entry.references === 0) {
    idleBytes -= entry.bytes;
    dispose(entry);
  }
  devLog("eviction", { bytes: entry.bytes });
}

function trimIdle() {
  for (const entry of entries.values()) {
    if (idleBytes <= IDLE_LIMIT) break;
    if (entry.references === 0) evict(entry);
  }
}

function release(entry: Entry) {
  if (entry.references <= 0) return;
  entry.references--;
  if (entry.references !== 0) return;
  if (entry.evicted) dispose(entry);
  else {
    idleBytes += entry.bytes;
    entries.delete(entry.key);
    entries.set(entry.key, entry);
    if (entry.bytes > IDLE_LIMIT) evict(entry);
    else trimIdle();
  }
}

function lease(entry: Entry): MediaLease {
  let released = false;
  return {
    uri: entry.uri,
    release: () => {
      if (released) return;
      released = true;
      release(entry);
    },
  };
}

export function setMediaCacheOwner(userId: string | null) {
  if (owner === userId) return;
  owner = userId;
  generation++;
  for (const request of pending.values()) request.controller.abort();
  pending.clear();
  for (const entry of entries.values()) evict(entry);
  entries.clear();
  idleBytes = 0;
}

export function recordMediaGet(bytes?: number) {
  if (process.env.NODE_ENV !== "development") return;
  if (bytes === undefined) {
    getCount++;
    devLog("GET /dm/media", { requests: getCount });
  } else devLog("GET bytes", { bytes });
}

export function invalidateMedia(key: MediaCacheKey) {
  const entry = entries.get(cacheKey(key));
  if (entry) evict(entry);
}

const aborted = () => Object.assign(new Error("Media request cancelled."), { name: "AbortError" });

function waitFor(request: Pending, signal: AbortSignal): Promise<MediaLease> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(aborted()); return; }
    request.waiters++;
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", onAbort);
      if (request.completed) release(request.completed);
      else if (--request.waiters === 0) request.controller.abort();
      reject(aborted());
    };
    signal.addEventListener("abort", onAbort, { once: true });
    request.promise.then((entry) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", onAbort);
      resolve(lease(entry));
    }, (error) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", onAbort);
      reject(error);
    });
  });
}

export function acquireMedia(
  key: MediaCacheKey,
  load: (signal: AbortSignal) => Promise<LoadedMedia>,
  signal: AbortSignal,
): Promise<MediaLease> {
  if (signal.aborted) return Promise.reject(aborted());
  if (!owner || owner !== key.userId) return Promise.reject(aborted());
  const id = cacheKey(key);
  const cached = entries.get(id);
  if (cached) {
    if (cached.references === 0) idleBytes -= cached.bytes;
    cached.references++;
    entries.delete(id);
    entries.set(id, cached);
    devLog("hit");
    return Promise.resolve(lease(cached));
  }

  let request = pending.get(id);
  if (request?.controller.signal.aborted) {
    pending.delete(id);
    request = undefined;
  }
  if (request) devLog("request joined");
  else {
    devLog("miss");
    const controller = new AbortController();
    const next: Pending = { controller, generation, waiters: 0, promise: undefined! };
    next.promise = Promise.resolve().then(() => load(controller.signal)).then((media) => {
      if (controller.signal.aborted || next.generation !== generation || owner !== key.userId) {
        try { media.dispose(); } catch { /* Temporary file cleanup is best effort. */ }
        throw aborted();
      }
      const entry: Entry = { ...media, key: id, references: next.waiters, evicted: false };
      next.completed = entry;
      if (entry.references > 0) entries.set(id, entry);
      else dispose(entry);
      return entry;
    });
    next.promise.then(() => { if (pending.get(id) === next) pending.delete(id); },
      () => { if (pending.get(id) === next) pending.delete(id); });
    pending.set(id, next);
    request = next;
  }
  return waitFor(request, signal);
}
