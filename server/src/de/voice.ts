// German speech with ElevenLabs: native German voices from ElevenLabs' library, chosen in a listening test on
// 25 Dec 2026 (Susi, Ben). Everything is made once and kept in DE_MEDIA/tts/<hash>.mp3, so reviews and replays
// cost nothing.
//
// Two kinds of use:
//   - content audio: clip cards written as `lines` (speaker + text) instead of a book track get one mp3 for the whole
//     dialogue. Made ahead by `node server/src/de/cli.ts audio` (so a round never waits), or on first serve.
//   - tap to hear: a word or sentence in the word popup, made on the first tap (POST /api/de/say).
//
// Budget: German has its own monthly cap inside the shared ElevenLabs plan (DE_CAP_USD, by the same per-character
// estimate the ledger uses for Scroll Stack, purposes starting with "de-"), so neither app can use up the other's
// share. Over the cap, new audio isn't made (cards still show their text); cached audio keeps playing.
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { sql } from "../db/index.ts";
import { assertBudget } from "../llm.ts";
import { DE_MEDIA } from "./content.ts";

const run = promisify(execFile);
const MODEL = "eleven_v4_turbo";
// the same estimate as video/voice.ts: Creator plan $22 for 121k credits, about 0.22 credits per character on v4 Turbo
const USD_PER_CHAR = (22 / 121000) * 0.22;
/** about 25,000 credits a month */
export const DE_CAP_USD = Number(process.env.DE_CAP_USD ?? 4.5);
export const VOICES: Record<string, string> = {
  F: "v3V1d2rk6528UrLKRuy8", // Susi: female, middle-aged, conversational
  M: "aTTiK3YzK3dXETpuDE2h", // Ben: male, young, conversational
};

export class DeBudgetExceeded extends Error {}

export async function deSpent() {
  const [{ s }] = await sql`SELECT coalesce(sum(cost_usd), 0)::float AS s FROM budget_ledger
    WHERE provider = 'elevenlabs' AND purpose LIKE 'de-%' AND at >= date_trunc('month', now())`;
  return s as number;
}

const hash = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 16);
const key = () => {
  const k = process.env.ELEVENLABS_API_KEY;
  if (!k) throw new Error("ELEVENLABS_API_KEY is not set");
  return k;
};

/** Word timings (seconds) for karaoke listening: each word lights up while it's spoken (design review, 29 Dec). */
export type WordTime = { w: string; s: number; e: number };
const timesFile = (mp3: string) => mp3.replace(/\.mp3$/, ".json");

/** ElevenLabs' character timings → one entry per word. */
function wordTimes(a: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] }): WordTime[] {
  const out: WordTime[] = [];
  let cur: WordTime | null = null;
  a.characters.forEach((ch, i) => {
    if (/\s/.test(ch)) { if (cur) out.push(cur); cur = null; return; }
    if (!cur) cur = { w: "", s: a.character_start_times_seconds[i], e: 0 };
    cur.w += ch;
    cur.e = a.character_end_times_seconds[i];
  });
  if (cur) out.push(cur);
  return out;
}

/** `timed`: ask for the timings too (same price) and keep them next to the mp3 as .json. */
async function tts(text: string, voice: string, out: string, purpose: string, timed = false) {
  if ((await deSpent()) + text.length * USD_PER_CHAR > DE_CAP_USD) throw new DeBudgetExceeded(`German voice cap of $${DE_CAP_USD} reached`);
  await assertBudget("elevenlabs");
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICES[voice] ?? VOICES.F}${timed ? "/with-timestamps" : ""}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key(), "content-type": "application/json" },
    body: JSON.stringify({ text, model_id: MODEL, language_code: "de" }),
  });
  if (!r.ok) throw new Error(`ElevenLabs TTS failed: ${r.status} ${(await r.text()).slice(0, 300)}`);
  if (timed) {
    const j = await r.json() as { audio_base64: string; alignment?: Parameters<typeof wordTimes>[0] };
    writeFileSync(out, Buffer.from(j.audio_base64, "base64"));
    if (j.alignment) writeFileSync(timesFile(out), JSON.stringify(wordTimes(j.alignment)));
  } else writeFileSync(out, Buffer.from(await r.arrayBuffer()));
  await sql`INSERT INTO budget_ledger (provider, purpose, cost_usd, meta)
    VALUES ('elevenlabs', ${purpose}, ${text.length * USD_PER_CHAR}, ${sql.json({ chars: text.length, voice })})`;
}

const inFlight = new Map<string, Promise<string>>();
const once = (file: string, make: () => Promise<void>) => {
  const rel = `tts/${file}`;
  if (existsSync(join(DE_MEDIA, rel))) return Promise.resolve(rel);
  if (!inFlight.has(rel)) inFlight.set(rel, make().then(() => rel).finally(() => inFlight.delete(rel)));
  return inFlight.get(rel)!;
};

/** One word or sentence; returns the path under /de-media/. */
export function say(text: string, voice = "F") {
  const t = text.trim();
  mkdirSync(join(DE_MEDIA, "tts"), { recursive: true });
  // sentences get word timings (karaoke); single words don't need them
  const timed = t.includes(" ");
  return once(`${voice}-${hash(voice + "|" + t)}.mp3`, () => tts(t, voice, join(DE_MEDIA, "tts", `${voice}-${hash(voice + "|" + t)}.mp3`), "de-say", timed));
}

/** The word timings kept for an mp3 (older audio has none: the app spreads the words over the length instead). */
export function timesFor(rel: string): WordTime[] | undefined {
  try { return JSON.parse(readFileSync(timesFile(join(DE_MEDIA, rel)), "utf8")) as WordTime[]; } catch { return undefined; }
}

export type Line = { speaker: string; text: string; voice?: "F" | "M" };
export const dialogueFile = (lines: Line[]) => `d-${hash(lines.map((l) => `${l.voice ?? ""}${l.speaker}|${l.text}`).join("\n"))}.mp3`;

/** A dialogue: each line in its speaker's voice, 0.5 s apart, one mp3. Voice: `voice`, else speaker "M" → M, anything else → F. */
export function dialogue(lines: Line[]) {
  mkdirSync(join(DE_MEDIA, "tts"), { recursive: true });
  const file = dialogueFile(lines);
  return once(file, async () => {
    const dir = join(DE_MEDIA, "tts", `.tmp-${file}`);
    mkdirSync(dir, { recursive: true });
    try {
      const parts: string[] = [];
      for (const [i, l] of lines.entries()) {
        const p = join(dir, `${i}.mp3`);
        await tts(l.text, l.voice ?? (l.speaker === "M" ? "M" : "F"), p, "de-clip");
        parts.push(p);
      }
      await run("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", "0.5", join(dir, "gap.wav")]);
      const list = parts.flatMap((p) => [`file '${p}'`, `file '${join(dir, "gap.wav")}'`]).join("\n");
      writeFileSync(join(dir, "list.txt"), list);
      await run("ffmpeg", ["-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", join(dir, "list.txt"),
        "-ar", "44100", "-ac", "1", "-b:a", "128k", join(DE_MEDIA, "tts", file)]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
