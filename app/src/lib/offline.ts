// Offline support: the next few videos are downloaded ahead of time, the last feed is kept on disk,
// and watch/like events made with no connection wait in an outbox until the PC is reachable again.
import { Directory, File, Paths } from "expo-file-system";
import { SERVER } from "./config";
import type { FeedItem, VideoItem } from "./types";

const videos = new Directory(Paths.document, "videos");
const feedFile = new File(Paths.document, "feed.json");
const outboxFile = new File(Paths.document, "outbox.json");
const AHEAD = 6;      // videos to keep ready past the current one
const KEEP = 40;      // most video files kept on the phone

try { videos.create({ idempotent: true, intermediates: true }); } catch {}

const fileFor = (id: number) => new File(videos, `${id}.mp4`);

export function dropLocalVideo(id: number) {
  try { const f = fileFor(id); if (f.exists) f.delete(); } catch {}
}

/** A local file URI for a video if it has been downloaded, else null. A copy whose size doesn't match the
 *  server's (a download that was cut off) is deleted, so the video streams instead of stopping part way. */
export function localVideo(id: number, bytes?: number): string | null {
  try {
    const f = fileFor(id);
    if (!f.exists) return null;
    if (bytes && f.size !== bytes) {
      f.delete();
      return null;
    }
    return f.uri;
  } catch {
    return null;
  }
}

let busy = false;
/** Download the next videos after `from`, one at a time, then prune old files. */
export async function prefetch(items: FeedItem[], from: number) {
  if (busy) return;
  busy = true;
  try {
    const next = items.slice(from, from + AHEAD + 1).filter((i): i is VideoItem => i.kind === "video");
    for (const v of next) {
      if (localVideo(v.id, v.bytes)) continue;
      try {
        // the download lands in a temp file and is moved into place only on success
        await File.downloadFileAsync(SERVER + v.url, fileFor(v.id));
      } catch {
        break; // offline or the PC is down: try again on the next scroll
      }
    }
    prune(items);
  } finally {
    busy = false;
  }
}

function prune(items: FeedItem[]) {
  const files = videos.list().filter((f): f is File => f instanceof File && f.name.endsWith(".mp4"));
  if (files.length <= KEEP) return;
  const inFeed = new Set(items.map((i) => `${i.id}.mp4`));
  const old = files
    .filter((f) => !inFeed.has(f.name))
    .sort((a, b) => (a.modificationTime ?? 0) - (b.modificationTime ?? 0));
  for (const f of old.slice(0, files.length - KEEP)) {
    try { f.delete(); } catch {}
  }
}

// --- last feed, for opening the app with no connection ---
export function saveFeed(items: FeedItem[]) {
  try { feedFile.write(JSON.stringify(items)); } catch {}
}

/** The last saved feed, keeping only videos that are on the phone (and quiz cards). */
export async function cachedFeed(): Promise<FeedItem[]> {
  try {
    if (!feedFile.exists) return [];
    const items = JSON.parse(await feedFile.text()) as FeedItem[];
    return items.filter((i) => i.kind === "quiz" || localVideo(i.id));
  } catch {
    return [];
  }
}

// --- outbox ---
type Pending = { path: string; body: unknown };
const readOutbox = (): Pending[] => {
  try { return outboxFile.exists ? JSON.parse(outboxFile.textSync()) : []; } catch { return []; }
};
const writeOutbox = (p: Pending[]) => { try { outboxFile.write(JSON.stringify(p)); } catch {} };

export function queue(path: string, body: unknown) {
  writeOutbox([...readOutbox(), { path, body }].slice(-500));
}

let flushing = false;
/** Send queued events in order; stops at the first failure. */
export async function flush() {
  if (flushing) return;
  flushing = true;
  try {
    let next: Pending | undefined;
    while ((next = readOutbox()[0])) {
      const r = await fetch(SERVER + next.path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(next.body),
      }).catch(() => null);
      if (!r) break; // still offline
      // sent, or rejected by the server: either way don't retry it. Re-read the file rather than writing back a
      // copy from before the request, which would drop anything queued while it was in flight.
      writeOutbox(readOutbox().slice(1));
    }
  } finally {
    flushing = false;
  }
}
