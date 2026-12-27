// What the phone keeps on disk:
//   round.json    the round in progress and how far you got, so closing the app mid-round costs nothing
//   words.json    the word list for tap-to-look-up (works offline)
//   outbox.json   answers and finished rounds made with no connection, sent when the PC is reachable again (each carries
//                 a client id, so one that did arrive before its reply got lost is never counted twice)
// (the offline bundle, its progress and the API key are in bundle.ts; downloaded media in media.ts)
import { File, Paths } from "expo-file-system";
import { SERVER } from "./config";
import { timedFetch } from "./net";
import type { Round, Word } from "./types";

const roundFile = new File(Paths.document, "round.json");
const wordsFile = new File(Paths.document, "words.json");
const outboxFile = new File(Paths.document, "outbox.json");

const readJson = <T,>(f: File, fallback: T): T => {
  try { return f.exists ? (JSON.parse(f.textSync()) as T) : fallback; } catch { return fallback; }
};
const writeJson = (f: File, v: unknown) => { try { f.write(JSON.stringify(v)); } catch {} };

// --- the round in progress (also a round from the offline bundle: the whole round is saved, so a power cut resumes on
// the exact card whichever way it came) ---
export type Saved = { round: Round; idx: number; right: number; graded: number; savedAt: number };
const RESUME_HOURS = 18; // after that, a fresh round fits the day better

export function savedRound(): Saved | null {
  const s = readJson<Saved | null>(roundFile, null);
  if (!s || Date.now() - s.savedAt > RESUME_HOURS * 3600_000 || s.idx >= s.round.cards.length) return null;
  return s;
}
export const saveRound = (s: Omit<Saved, "savedAt">) => writeJson(roundFile, { ...s, savedAt: Date.now() });
export const clearRound = () => { try { if (roundFile.exists) roundFile.delete(); } catch {} };

// --- word list ---
export const savedWords = () => readJson<Word[]>(wordsFile, []);
export const saveWords = (w: Word[]) => writeJson(wordsFile, w);

// --- outbox ---
type Pending = { path: string; body: unknown };
export function queue(path: string, body: unknown) {
  writeJson(outboxFile, [...readJson<Pending[]>(outboxFile, []), { path, body }].slice(-5000)); // two weeks offline: a few hundred answers + their check costs
}

export const pendingCount = () => readJson<Pending[]>(outboxFile, []).length;

let flushing = false;
/** Send queued posts in order; stops at the first one that can't get through. */
export async function flush() {
  if (flushing) return;
  flushing = true;
  try {
    let next: Pending | undefined;
    while ((next = readJson<Pending[]>(outboxFile, [])[0])) {
      const r = await timedFetch(SERVER + next.path, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(next.body),
      }, 8000).catch(() => null);
      if (!r || r.status >= 500) break; // still offline, or the PC is busy: keep it for later
      // re-read rather than write back an old copy, which would drop anything queued meanwhile
      writeJson(outboxFile, readJson<Pending[]>(outboxFile, []).slice(1));
    }
  } finally {
    flushing = false;
  }
}
