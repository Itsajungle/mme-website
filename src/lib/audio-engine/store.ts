import { mkdir, readFile, stat, writeFile } from "fs/promises";
import { join } from "path";

/**
 * Permanent home for ad audio. The working copy lives in /tmp/mme-audio, which is
 * emptied every time the site restarts. Each clip is also kept in a private storage
 * bucket and pulled back on demand, so an ad survives a restart.
 */
const DIR = "/tmp/mme-audio";
const BASE = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BUCKET = "mme-audio";

const kept = new Set<string>();
const inFlight = new Map<string, Promise<boolean>>();
let bucketReady: Promise<void> | null = null;

/** Scratch files that never need keeping. */
const SCRATCH = /^(raw-|pre-|fetch-)/;
const SAFE = /^[a-zA-Z0-9._-]+$/;

export function storeEnabled(): boolean {
  return !!(BASE && KEY);
}

export function isKept(filename: string): boolean {
  return kept.has(filename);
}

function auth(): Record<string, string> {
  return { apikey: KEY as string, Authorization: `Bearer ${KEY}` };
}

function ensureBucket(): Promise<void> {
  if (!bucketReady) {
    // 409 means it already exists, which is fine.
    bucketReady = fetch(`${BASE}/storage/v1/bucket`, {
      method: "POST",
      headers: { ...auth(), "Content-Type": "application/json" },
      body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }),
    }).then(() => undefined, () => { bucketReady = null; });
  }
  return bucketReady;
}

function contentType(filename: string): string {
  if (filename.endsWith(".mp4")) return "video/mp4";
  if (filename.endsWith(".png")) return "image/png";
  return filename.endsWith(".wav") ? "audio/wav" : filename.endsWith(".ogg") ? "audio/ogg" : "audio/mpeg";
}

/** Copy a working file to permanent storage. Safe to call repeatedly. */
export function keepAudio(filename: string): Promise<boolean> {
  if (!storeEnabled() || !SAFE.test(filename) || SCRATCH.test(filename)) return Promise.resolve(false);
  if (kept.has(filename)) return Promise.resolve(true);
  const running = inFlight.get(filename);
  if (running) return running;
  const job = (async () => {
    try {
      const bytes = await readFile(join(DIR, filename));
      await ensureBucket();
      const res = await fetch(`${BASE}/storage/v1/object/${BUCKET}/${filename}`, {
        method: "POST",
        headers: { ...auth(), "Content-Type": contentType(filename), "x-upsert": "true" },
        body: new Uint8Array(bytes),
      });
      if (!res.ok) {
        console.error("[audio-store] keep failed", filename, res.status);
        return false;
      }
      kept.add(filename);
      return true;
    } catch (e) {
      console.error("[audio-store] keep error", filename, e);
      return false;
    } finally {
      inFlight.delete(filename);
    }
  })();
  inFlight.set(filename, job);
  return job;
}

/** Bring a file back from permanent storage if the working copy has gone. */
export async function restoreAudio(filename: string): Promise<boolean> {
  if (!SAFE.test(filename)) return false;
  const path = join(DIR, filename);
  try {
    if ((await stat(path)).isFile()) return true;
  } catch { /* not there, try the store */ }
  if (!storeEnabled()) return false;
  try {
    const res = await fetch(`${BASE}/storage/v1/object/${BUCKET}/${filename}`, { headers: auth() });
    if (!res.ok) return false;
    await mkdir(DIR, { recursive: true });
    await writeFile(path, Buffer.from(await res.arrayBuffer()));
    kept.add(filename);
    return true;
  } catch (e) {
    console.error("[audio-store] restore error", filename, e);
    return false;
  }
}
