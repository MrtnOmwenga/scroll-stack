// Bites: 15-30 s shorts by the bite hosts (curriculum/personas.yaml -> bite_hosts), mixed into the feed.
// - Practice formats (spot the bug, this or that, pattern cue) only use concepts you've already watched.
// - Numbers and work tips may be new, but stay inside tracks you've started; every fact in them is checked
//   by a second, strict pass and the bite is dropped unless it's certain.
// Written by Haiku, voiced locally, rendered with the existing scene animations. Videos of type 'bite'.
import { LEARNER } from "../learner.ts";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import { sql } from "../db/index.ts";
import { HAIKU, json, looseJson } from "../llm.ts";
import { CURRICULUM, MEDIA, mediaBase } from "../paths.ts";
import { type Mood, pickMusic } from "./music.ts";
import { render } from "./render.ts";
import { localVoice, type VoiceJob } from "./review.ts";
import { SceneSchema } from "./schema.ts";
import { makeThumb } from "./thumb.ts";

export type BiteFormat = "spot-the-bug" | "this-or-that" | "pattern-cue" | "numbers" | "work-tip";
type Host = { name: string; handle: string; formats: BiteFormat[]; personality: string; tts: VoiceJob["tts"]; visuals: { color: string } };
export const biteHosts = (): Record<string, Host> => parse(readFileSync(join(CURRICULUM, "personas.yaml"), "utf8")).bite_hosts;

const PRACTICE: BiteFormat[] = ["spot-the-bug", "this-or-that", "pattern-cue"];
// how often each format comes up: practice most of the time
const WEIGHTS: Record<BiteFormat, number> = { "spot-the-bug": 3, "this-or-that": 3, "pattern-cue": 2, numbers: 1, "work-tip": 2 };
const MOOD: Record<BiteFormat, Mood> = { "spot-the-bug": "playful", "this-or-that": "playful", "pattern-cue": "playful", numbers: "wonder", "work-tip": "calm" };
const STOCK = 10; // unwatched bites to keep ready
// seconds of thinking time held on the first scene (music only) before the answer
const THINK: Record<BiteFormat, number> = { "spot-the-bug": 4, "this-or-that": 3, "pattern-cue": 3, numbers: 2, "work-tip": 0 };

const FORMATS: Record<BiteFormat, string> = {
  "spot-the-bug": `Scene 1 (kind "code"): 5-10 lines of realistic code using the concept, with exactly one bug that someone who
understood the concept would catch. Narration sets it up in one line and says "spot the bug" (one code step, no lines
highlighted, cue ""). Scene 2 (kind "code"): the fixed code, one step highlighting the fixed line(s); narration names the
bug and why it breaks, in 1-2 sentences.`,
  "this-or-that": `Scene 1 (kind "compare"): a concrete situation in one line, then two plausible options (left/right) that people
mix up. Narration: the situation, then "this... or that?". Scene 2 (kind "outro", heading "The answer"): narration gives the
right choice and the one reason that decides it; takeaway states the rule of thumb. The compare points describe each
option neutrally (what it means, not whether it's right): nothing on screen may give the answer away.`,
  "pattern-cue": `Scene 1 (kind "text"): a short problem statement in 2-3 on-screen lines, the kind you'd see in an interview.
Narration reads the key clues and asks "which pattern?". Scene 2 (kind "outro", heading "Pattern"): narration names the
pattern and the exact clue that gives it away; takeaway is "clue -> pattern" in a few words.`,
  numbers: `Scene 1 (kind "text"): ask the viewer to guess one number worth knowing about the concept (a size, a latency, a
default, a limit), with 2-3 lines of context. Scene 2 (kind "fact"): the number and what it means at work. Only use a
number that is well documented and stable (e.g. Postgres's default page size is 8 kB). No estimates presented as facts.`,
  "work-tip": `Scene 1 (kind "code" or "text"): the situation where people do it the slow or risky way. Scene 2 (kind "code" or
"outro"): the better way, as a real command, flag, query or snippet, and why. Only well-known, stable, documented behaviour.`,
};

const Bite = z.object({
  title: z.string().describe("Feed title, 50 characters max"),
  takeaway: z.string().describe("One line, 12 words max"),
  scenes: z.array(SceneSchema).describe("Exactly 2 scenes, as the format says"),
  facts: z.array(z.string()).describe("Every factual claim in the bite (numbers, defaults, behaviour, flags), one per line"),
});
type Bite = z.infer<typeof Bite>;

const SYSTEM = `You write 15-30 second "bites" for a personal short-video app that teaches computer science to one person.
The viewer: ${LEARNER} Interview-pattern code is in Python.
A bite is ONE small thing with no setup: no greeting, no intro, no recap, no outro chatter.

Rules:
- 35 to 70 words of narration across both scenes. Spoken English, short sentences, contractions.
- Narration is read by text-to-speech: write symbols as spoken ("O of n"), no code or markdown in narration.
- Screen and voice work together; don't read the screen word for word.
- Code: 12 lines max, 46 characters per line max, steps' "lines" are 1-based; cue can be "".
- Fill only the field matching each scene's kind; others null; lines [] unless kind is text or hook.
- Be technically exact. If you're not certain something is true, don't say it.
- List every factual claim in "facts".

Reply with one JSON object only, in a \`\`\`json block, with exactly this shape:
{
  "title": string,                      // feed title, 50 characters max
  "takeaway": string,                   // one line, 12 words max
  "facts": [string],                    // every factual claim, one per item
  "scenes": [                           // exactly 2 scenes
    {
      "kind": "text" | "code" | "compare" | "fact" | "outro",
      "narration": string,
      "heading": string,                // 6 words max, "" for none
      "lines": [string],                // text: 2-4 lines of 7 words max; else []
      "code": null | { "language": string, "source": string,
                       "steps": [{ "lines": [1-based line numbers], "note": string /* 8 words max */, "cue": "" }] /* 1-2 */ },
      "array": null, "diagram": null,
      "compare": null | { "left": { "title": string, "points": [2-3 strings, 5 words max] }, "right": { same } },
      "fact": null | { "value": string /* a number or 1-2 words */, "caption": string }
    }
  ]
}`;

const Check = z.object({ verdict: z.enum(["certain", "doubtful"]), problems: z.array(z.string()) });

/** Strict second pass for numbers and tips: every fact must be certainly true, or the bite is dropped. */
async function factCheck(b: Bite, id: string) {
  const r = await json({
    purpose: `bite-check:${id}`, model: HAIKU, effort: "high", maxTokens: 6000, schema: Check,
    system: `You are a strict technical fact-checker. Given a short educational script and its list of claims, answer
"certain" only if every claim is true, current, and stated precisely enough not to mislead. Version-dependent or
"it depends" claims stated as universal are "doubtful". Anything you're not sure of is "doubtful". List problems.`,
    messages: [{ role: "user", content: `Claims:\n${b.facts.map((f) => `- ${f}`).join("\n")}\n\nScript:\n${b.scenes.map((s) => s.narration).join("\n")}` }],
  });
  return r;
}

const pickWeighted = (fs: BiteFormat[], n: number): BiteFormat[] => {
  const bag = fs.flatMap((f) => Array(WEIGHTS[f]).fill(f) as BiteFormat[]);
  return Array.from({ length: n }, () => bag[Math.floor(Math.random() * bag.length)]);
};

/** Make bites until STOCK unwatched are ready (at most `max` per run). Returns how many became ready. */
export async function makeBites(max: number, log = console.log): Promise<number> {
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM videos v WHERE v.type = 'bite' AND v.status = 'ready'
    AND NOT EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = v.id AND w.completed)`;
  const want = Math.min(max, STOCK - n);
  if (want <= 0) return 0;
  const watched = await sql<{ id: string; title: string; track_id: string }[]>`
    SELECT DISTINCT c.id, c.title, c.track_id FROM videos v JOIN concepts c ON c.id = v.concept_id
    WHERE v.type NOT IN ('review', 'bite', 'answer') AND EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = v.id AND w.completed)`;
  if (!watched.length) return 0;
  const tracks = [...new Set(watched.map((w) => w.track_id))];
  const started = await sql<{ id: string; title: string }[]>`SELECT id, title FROM concepts WHERE track_id IN ${sql(tracks)}`;
  const hosts = biteHosts();
  const hostFor = (f: BiteFormat) => Object.entries(hosts).find(([, h]) => h.formats.includes(f))![0];

  const plans = pickWeighted(Object.keys(WEIGHTS) as BiteFormat[], want).map((format) => {
    const pool = PRACTICE.includes(format) ? watched : started;
    const c = pool[Math.floor(Math.random() * pool.length)];
    return { format, conceptId: c.id, concept: c.title, hostId: hostFor(format) };
  });

  const made: { id: number; dir: string; b: Bite; p: (typeof plans)[number] }[] = [];
  const jobs: VoiceJob[] = [];
  for (const p of plans) {
    const h = hosts[p.hostId];
    const before = await sql`SELECT title FROM videos WHERE type = 'bite' AND concept_id = ${p.conceptId}`;
    let b: Bite;
    try {
      b = await looseJson({
        purpose: `bite:${p.format}:${p.conceptId}`, model: HAIKU, system: SYSTEM, schema: Bite, effort: "medium", maxTokens: 8000,
        messages: [{ role: "user", content: `You are ${h.name} (${h.handle}). ${h.personality.trim()}
Format: ${p.format}
${FORMATS[p.format]}

Concept: ${p.concept}
${before.length ? `Bites already made on it (do something different): ${before.map((r) => r.title).join("; ")}` : ""}` }],
      });
      if (b.scenes.length < 2) throw new Error("needs 2 scenes");
      if (!PRACTICE.includes(p.format)) {
        const c = await factCheck(b, p.conceptId);
        if (c.verdict !== "certain") {
          log(`[bites] dropped ${p.format} on ${p.conceptId}: ${c.problems.join("; ")}`);
          continue;
        }
      }
    } catch (e) {
      log(`[bites] ${p.format} on ${p.conceptId} failed: ${e}`);
      continue;
    }
    b.scenes = b.scenes.slice(0, 2);
    const [v] = await sql`INSERT INTO videos (concept_id, persona_id, type, title, script, status)
      VALUES (${p.conceptId}, ${p.hostId}, 'bite', ${b.title}, ${sql.json({ ...b, format: p.format })}, 'draft') RETURNING id`;
    const dir = join(MEDIA, "videos", String(v.id));
    mkdirSync(dir, { recursive: true });
    made.push({ id: v.id, dir, b, p });
    b.scenes.forEach((s, k) => jobs.push({ text: s.narration, out: join(dir, `scene-${k}.mp3`), tts: h.tts }));
  }
  if (!made.length) return 0;

  let voiced;
  try {
    voiced = await localVoice(jobs, log);
  } catch (e) {
    for (const m of made) await sql`UPDATE videos SET status = 'failed', error = ${String(e)} WHERE id = ${m.id}`;
    throw e;
  }
  const base = mediaBase();
  let ready = 0;
  for (const { id, dir, b, p } of made) {
    try {
      const h = hosts[p.hostId];
      const audio = b.scenes.map((_, k) => {
        const x = voiced.get(join(dir, `scene-${k}.mp3`));
        if (!x || x.error) throw new Error("voice missing");
        return { src: `${base}/videos/${id}/scene-${k}.mp3`, duration: x.duration, think: k === 0 ? THINK[p.format] : 0, words: x.words.filter((w) => /[a-z0-9]/i.test(w.text)) };
      });
      const m = pickMusic("shared", MOOD[p.format], id);
      const props = {
        script: { title: b.title, takeaway: b.takeaway, scenes: b.scenes },
        audio,
        music: m ? `${base}/${m}` : null,
        conceptTitle: p.concept,
        videoType: "bite",
        persona: { id: p.hostId, name: h.name, handle: h.handle, color: h.visuals.color, style: "bite", signature: "" },
      };
      writeFileSync(join(dir, "props.json"), JSON.stringify(props, null, 2));
      await sql`UPDATE videos SET status = 'rendering' WHERE id = ${id}`;
      const { durationS } = await render(props, join(dir, "video.mp4"));
      await makeThumb(join(dir, "video.mp4")).catch(() => {});
      await sql`UPDATE videos SET status = 'ready', file = ${`videos/${id}/video.mp4`}, duration_s = ${durationS}, ready_at = now() WHERE id = ${id}`;
      ready++;
      log(`[bites] #${id} ${p.format} on ${p.conceptId} by ${h.name}: ${durationS.toFixed(1)}s`);
    } catch (e) {
      await sql`UPDATE videos SET status = 'failed', error = ${String(e)} WHERE id = ${id}`;
      log(`[bites] #${id} failed: ${e}`);
    }
  }
  return ready;
}
