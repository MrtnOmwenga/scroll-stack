// German course content: loaded from DE_DATA (default ~/deutsch-data), never from git, because most of it comes from
// the Motive books. Layout:
//   content/course.yaml        units in teaching order: { units: [L10-A1b, L10-A2, ...] }
//   content/units/<unit>.yaml  one unit: concepts, words, rounds of cards (schema below)
//   content/reviews/*.yaml     review cards per concept, used for spaced reviews and mistakes: { cards: [...] }
//   content/syllabus.yaml      the whole level (A2: L9–L18) with every lesson and section, for the progress map; lessons
//                              done before the app are marked done. Units point into it with lesson + section.
//   content/scenes/*.yaml      review scenes: one situation, several cards on several concepts (like a book section):
//                              { scenes: [{ id, title, concepts, scene, cards }] }. Served when their concepts are due.
//   tutor/wortschatz.md        copy of the laptop's word list (the source of truth for der/die/das, plurals, verb notes)
//   media/                     audio: book tracks and generated clips, served at /de-media/
// Every card carries its own answer and a one-line explanation, so the phone checks closed cards offline.
// Content is re-read when a file changes (mtime check), so new units need no restart.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";

export const DE_DATA = process.env.DE_DATA ?? join(homedir(), "deutsch-data");
export const DE_MEDIA = join(DE_DATA, "media");

const ask = z.object({
  q: z.string(),
  options: z.array(z.string()).min(2),
  answer: z.number().int(),
});

const base = {
  id: z.string(),
  concept: z.string().optional(),
  /** one-line rule or reason shown after answering */
  explain: z.string().optional(),
  /** English gloss, shown on tap */
  en: z.string().optional(),
  /** a picture shown above the card (path under media/, e.g. img/L10-coats.webp) and its description */
  image: z.string().optional(),
  imageAlt: z.string().optional(),
};

/** The component kit: each card type is one layout on the phone. */
export const Card = z.discriminatedUnion("type", [
  // a piece of audio with German captions, optionally a question. Either a book track (`audio`, cut by start/end) or a
  // generated dialogue (`lines`, made with ElevenLabs by voice.ts; speaker F or M)
  z.object({ ...base, type: z.literal("clip"), audio: z.string().optional(), start: z.number().optional(), end: z.number().optional(),
    lines: z.array(z.object({ speaker: z.string(), text: z.string(), voice: z.enum(["F", "M"]).optional() })).optional(),
    text: z.string(), ask: ask.optional(),
    // sentence timings [start, end, sentence] for book clips: filled in from content/timing.yaml (made by timing.py)
    segs: z.array(z.tuple([z.number(), z.number(), z.string()])).optional() }),
  // multiple choice
  z.object({ ...base, type: z.literal("mcq"), q: z.string(), options: z.array(z.string()).min(2), answer: z.number().int(),
    audio: z.string().optional() }),
  // fill the gap: ___ in text; any of `answer` counts (umlaut spellings are normalised on the phone)
  z.object({ ...base, type: z.literal("gap"), text: z.string(), hint: z.string().optional(), answer: z.array(z.string()).min(1) }),
  // put the words in order
  z.object({ ...base, type: z.literal("tiles"), prompt: z.string(), tiles: z.array(z.string()).min(2),
    answer: z.array(z.array(z.string())).min(1) }),
  // match left to right; pairs are listed matched, the phone shuffles the right column
  z.object({ ...base, type: z.literal("match"), prompt: z.string(), pairs: z.array(z.tuple([z.string(), z.string()])).min(2) }),
  // free typing: translation or a short answer. `answer` = model answers; anything else is checked by Haiku
  // `long`: a writing task (a few sentences, a big box), with `questions` to answer one by one, like the laptop sessions
  z.object({ ...base, type: z.literal("type"), prompt: z.string(), answer: z.array(z.string()).min(1),
    scope: z.string().optional(), long: z.boolean().optional(), questions: z.array(z.string()).optional() }),
  // grammar the "show, then name" way: examples first, the learner guesses, then the rule
  z.object({ ...base, type: z.literal("pattern"), title: z.string(), examples: z.array(z.string()).min(2),
    guess: ask.optional(), rule: z.string(), table: z.array(z.array(z.string())).optional() }),
  // a short reading text (one paragraph), optionally with a question
  z.object({ ...base, type: z.literal("read"), title: z.string().optional(), text: z.string(), ask: ask.optional() }),
  // new words met in one sentence: the sentence, then the words with their details
  z.object({ ...base, type: z.literal("words"), sentence: z.string(), audio: z.string().optional(),
    words: z.array(z.object({ de: z.string(), en: z.string(), note: z.string().optional() })).min(1) }),
  // plain information (a tip, a cultural note, "Runde fertig" texts are made by the phone, not here)
  z.object({ ...base, type: z.literal("info"), title: z.string(), body: z.string() }),
]);
export type Card = z.infer<typeof Card>;

/** The situation a round is set in, shown pinned above its cards (a short text, optionally with audio). */
export const Scene = z.object({
  title: z.string(),
  text: z.string().optional(),
  en: z.string().optional(),
  image: z.string().optional(), imageAlt: z.string().optional(),
  audio: z.string().optional(), start: z.number().optional(), end: z.number().optional(),
  lines: z.array(z.object({ speaker: z.string(), text: z.string(), voice: z.enum(["F", "M"]).optional() })).optional(),
});
export type Scene = z.infer<typeof Scene>;

/** A step of a book section. `step` names what kind (Einstieg, Lesen, Regel, Hören, Anwenden, Schreiben, Test); its
 *  length follows the content, as many cards as the book part needs. */
const Round = z.object({ id: z.string(), title: z.string().optional(), step: z.string().optional(), scene: Scene.optional(),
  cards: z.array(Card).min(1) });
const ReviewScene = z.object({ id: z.string(), title: z.string(), concepts: z.array(z.string()).min(1), scene: Scene, cards: z.array(Card).min(2) });
export type ReviewScene = z.infer<typeof ReviewScene>;
const Unit = z.object({
  unit: z.string(),
  title: z.string(),
  lesson: z.number().int(),
  /** which part of the lesson in the syllabus: A, B, C, Test (counts towards the level), or R (re-entry/review only) */
  section: z.string().default("R"),
  /** "Du lernst …": one line each, shown when the section starts */
  goals: z.array(z.string()).default([]),
  concepts: z.array(z.string()).default([]),
  words: z.array(z.string()).default([]),
  rounds: z.array(Round).min(1),
});
export type Unit = z.infer<typeof Unit>;
export type Round = z.infer<typeof Round>;
const Course = z.object({ units: z.array(z.string()) });
const Syllabus = z.object({
  level: z.string(),
  lessons: z.array(z.object({
    lesson: z.number().int(), title: z.string(), emoji: z.string().default("📘"), page: z.number().int().optional(),
    done: z.boolean().default(false),
    sections: z.array(z.object({ id: z.string(), title: z.string() })).min(1),
  })),
});
export type Syllabus = z.infer<typeof Syllabus>;

/** Rough minutes a set of cards takes (to show what the next step asks of you before you start). */
const SECONDS: Record<string, number> = { clip: 75, mcq: 15, gap: 25, tiles: 30, match: 40, type: 50, pattern: 45, read: 60, words: 30, info: 15 };
export const minutes = (cards: Card[]) =>
  Math.max(1, Math.round(cards.reduce((s, c) => s + (c.type === "type" && c.long ? 240 : c.type === "clip" && c.end !== undefined
    ? (c.end - (c.start ?? 0)) * 3 + 20 : SECONDS[c.type] ?? 30), 0) / 60));
const Reviews = z.object({ cards: z.array(Card) });
const Scenes = z.object({ scenes: z.array(ReviewScene) });

/** Cards answered right or wrong: everything except info and words cards (and pattern/clip/read without a question). */
export function isGraded(c: Card) {
  if (c.type === "info" || c.type === "words") return false;
  if (c.type === "pattern" || c.type === "clip" || c.type === "read") return !!(c.type === "pattern" ? c.guess : c.ask);
  return true;
}

let cache: { stamp: string; syllabus: Syllabus | null; units: Unit[]; reviews: Card[]; scenes: ReviewScene[]; byRound: Map<string, { unit: Unit; round: Round }> } | null = null;

function stampOf(dir: string): string {
  if (!existsSync(dir)) return "";
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name.endsWith(".yaml"))
    .map((f) => { const p = join(f.parentPath, f.name); return `${p}:${statSync(p).mtimeMs}`; })
    .sort()
    .join("|");
}

/** All content, validated. Throws with the file name and problem when something doesn't match the schema. */
export function content() {
  const dir = join(DE_DATA, "content");
  const stamp = stampOf(dir);
  if (cache && cache.stamp === stamp) return cache;
  const read = <T extends z.ZodType>(file: string, schema: T): z.infer<T> => {
    const r = schema.safeParse(parse(readFileSync(file, "utf8")));
    if (!r.success) throw new Error(`${file}: ${r.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
    return r.data;
  };
  const course = existsSync(join(dir, "course.yaml")) ? read(join(dir, "course.yaml"), Course) : { units: [] };
  const units = course.units.map((u) => read(join(dir, "units", `${u}.yaml`), Unit));
  const syllabus = existsSync(join(dir, "syllabus.yaml")) ? read(join(dir, "syllabus.yaml"), Syllabus) : null;
  const revDir = join(dir, "reviews");
  const reviews = existsSync(revDir)
    ? readdirSync(revDir).filter((f) => f.endsWith(".yaml")).sort().flatMap((f) => read(join(revDir, f), Reviews).cards)
    : [];
  const sceneDir = join(dir, "scenes");
  const scenes = existsSync(sceneDir)
    ? readdirSync(sceneDir).filter((f) => f.endsWith(".yaml")).sort().flatMap((f) => read(join(sceneDir, f), Scenes).scenes)
    : [];
  // sentence timings for book clips (tutor/app/timing.py), so the phone can replay one sentence at a time
  const timingFile = join(dir, "timing.yaml");
  const timing = existsSync(timingFile)
    ? read(timingFile, z.record(z.string(), z.array(z.tuple([z.number(), z.number(), z.string()]))).nullable()) ?? {}
    : {};
  for (const c of [...units.flatMap((u) => u.rounds.flatMap((r) => r.cards)), ...reviews, ...scenes.flatMap((x) => x.cards)])
    if (c.type === "clip" && timing[c.id]) c.segs = timing[c.id];
  const byRound = new Map<string, { unit: Unit; round: Round }>();
  const ids = new Set<string>();
  for (const unit of units)
    for (const round of unit.rounds) {
      if (byRound.has(round.id)) throw new Error(`round id ${round.id} is used twice`);
      byRound.set(round.id, { unit, round });
      for (const c of round.cards) {
        if (ids.has(c.id)) throw new Error(`card id ${c.id} is used twice`);
        if (c.type === "clip" && !c.audio && !c.lines?.length) throw new Error(`clip ${c.id} needs audio or lines`);
        ids.add(c.id);
      }
    }
  for (const c of reviews) {
    if (ids.has(c.id)) throw new Error(`card id ${c.id} is used twice`);
    if (!c.concept) throw new Error(`review card ${c.id} has no concept`);
    ids.add(c.id);
  }
  const sceneIds = new Set<string>();
  for (const sc of scenes) {
    if (sceneIds.has(sc.id)) throw new Error(`scene id ${sc.id} is used twice`);
    sceneIds.add(sc.id);
    for (const c of sc.cards) {
      if (ids.has(c.id)) throw new Error(`card id ${c.id} is used twice`);
      if (!c.concept && c.type !== "info" && c.type !== "words") throw new Error(`scene card ${c.id} has no concept`);
      ids.add(c.id);
    }
  }
  if (syllabus)
    for (const u of units)
      if (u.section !== "R" && !syllabus.lessons.some((l) => l.lesson === u.lesson && l.sections.some((x) => x.id === u.section)))
        throw new Error(`unit ${u.unit}: lesson ${u.lesson} section ${u.section} isn't in syllabus.yaml`);
  cache = { stamp, syllabus, units, reviews, scenes, byRound };
  return cache;
}
