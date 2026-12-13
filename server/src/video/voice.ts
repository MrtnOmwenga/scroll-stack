// Text-to-speech with word timings. ElevenLabs for now; the interface allows another provider later.
import { execFile } from "node:child_process";
import { renameSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";
import { sql } from "../db/index.ts";

export type Word = { text: string; start: number; end: number };
export type Voiced = { file: string; duration: number; words: Word[] };

// v4 Turbo: same voices as v4 at half the credits; no audible difference in our test (2026-12-13)
const MODEL = "eleven_v4_turbo";
// Starter plan: ~$5 for 40k characters. Used only for the spend ledger.
// Creator plan: $22 for 121k credits a month (the quota check in the worker is the real limit)
// $22 for 121k credits; eleven_v4_turbo measured at about 0.22 credits per character
const USD_PER_CHAR = (22 / 121000) * 0.22;

export async function voiceQuota() {
  const r = await fetch("https://api.elevenlabs.io/v1/user/subscription", { headers: { "xi-api-key": key() } });
  if (!r.ok) throw new Error(`ElevenLabs subscription check failed: ${r.status}`);
  const d = await r.json();
  return {
    used: d.character_count as number,
    limit: d.character_limit as number,
    tier: d.tier as string,
    resetAt: d.next_character_count_reset_unix ? new Date(d.next_character_count_reset_unix * 1000) : null,
  };
}

const key = () => {
  const k = process.env.ELEVENLABS_API_KEY;
  if (!k) throw new Error("ELEVENLABS_API_KEY is not set");
  return k;
};

/** pace > 1 speeds the narration up afterwards (pitch kept): v4 ignores ElevenLabs' own speed setting. */
export async function speak(text: string, voiceId: string, outFile: string, purpose: string, pace = 1): Promise<Voiced> {
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/with-timestamps?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key(), "content-type": "application/json" },
    body: JSON.stringify({ text, model_id: MODEL }),
  });
  if (!r.ok) throw new Error(`ElevenLabs TTS failed: ${r.status} ${(await r.text()).slice(0, 300)}`);
  const d = await r.json();
  writeFileSync(outFile, Buffer.from(d.audio_base64, "base64"));
  await sql`INSERT INTO budget_ledger (provider, purpose, cost_usd, meta)
    VALUES ('elevenlabs', ${purpose}, ${text.length * USD_PER_CHAR}, ${sql.json({ chars: text.length })})`;
  const a = d.alignment as { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] };
  let duration = a.character_end_times_seconds.at(-1) ?? 0;
  let words = toWords(a);
  if (pace !== 1) {
    const tmp = outFile.replace(/\.mp3$/, ".pace.mp3");
    await promisify(execFile)("ffmpeg", ["-loglevel", "error", "-y", "-i", outFile, "-af", `atempo=${pace}`, "-b:a", "128k", tmp]);
    renameSync(tmp, outFile);
    duration /= pace;
    words = words.map((w) => ({ ...w, start: w.start / pace, end: w.end / pace }));
  }
  return { file: outFile, duration, words };
}

function toWords(a: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] }): Word[] {
  const words: Word[] = [];
  let cur: Word | null = null;
  a.characters.forEach((ch, i) => {
    if (/\s/.test(ch)) {
      if (cur) words.push(cur);
      cur = null;
      return;
    }
    if (!cur) cur = { text: "", start: a.character_start_times_seconds[i], end: 0 };
    cur.text += ch;
    cur.end = a.character_end_times_seconds[i];
  });
  if (cur) words.push(cur);
  return words;
}
