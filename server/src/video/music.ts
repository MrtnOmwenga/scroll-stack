// Background music library (curriculum/music.yaml -> media/music/<id>.mp3), generated once with ElevenLabs Music.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { sql } from "../db/index.ts";
import { CURRICULUM, MEDIA } from "../paths.ts";

export const MOODS = ["hype", "playful", "calm", "wonder", "tension", "mystery"] as const;
export type Mood = (typeof MOODS)[number];
type Track = { owner: string; mood: Mood; prompt: string };

const lib = () => parse(readFileSync(join(CURRICULUM, "music.yaml"), "utf8")) as { common: string; tracks: Record<string, Track> };
const DIR = join(MEDIA, "music");
// Creator plan: $22 for 121k credits; music measured at ~825 credits per 60 s track
const USD_PER_TRACK = (22 / 121000) * 825;

/** Generate any tracks in the library that don't exist yet. */
export async function generateLibrary(log = console.log) {
  const { common, tracks } = lib();
  mkdirSync(DIR, { recursive: true });
  for (const [id, t] of Object.entries(tracks)) {
    const out = join(DIR, `${id}.mp3`);
    if (existsSync(out)) continue;
    const r = await fetch("https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128", {
      method: "POST",
      headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY!, "content-type": "application/json" },
      body: JSON.stringify({ prompt: `${t.prompt}. ${common}`, music_length_ms: 60000, model_id: "music_v2_5", force_instrumental: true }),
    });
    if (!r.ok) {
      log(`[music] ${id} failed: ${r.status} ${(await r.text()).slice(0, 300)}`);
      continue;
    }
    writeFileSync(out, Buffer.from(await r.arrayBuffer()));
    await sql`INSERT INTO budget_ledger (provider, purpose, cost_usd, meta) VALUES ('elevenlabs', ${`music:${id}`}, ${USD_PER_TRACK}, ${sql.json({ mood: t.mood })})`;
    log(`[music] ${id} (${t.owner}, ${t.mood}) done`);
  }
}

/** A track for this creator (or "shared") and mood: exact mood first, then any of theirs, then shared. Varies by seed. */
export function pickMusic(owner: string, mood: Mood | null | undefined, seed: number): string | null {
  const all = Object.entries(lib().tracks).filter(([id]) => existsSync(join(DIR, `${id}.mp3`)));
  const tiers = [
    all.filter(([, t]) => t.owner === owner && t.mood === mood),
    all.filter(([, t]) => t.owner === owner),
    all.filter(([, t]) => t.owner === "shared" && t.mood === mood),
    all.filter(([, t]) => t.owner === "shared"),
  ];
  const pool = tiers.find((t) => t.length);
  return pool ? `music/${pool[seed % pool.length][0]}.mp3` : null;
}

/** The moods this creator has tracks for (so the script writer only picks from those). */
export const moodsFor = (owner: string): Mood[] => [...new Set(Object.values(lib().tracks).filter((t) => t.owner === owner).map((t) => t.mood))];
