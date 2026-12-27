// Lesen & Hören: topics (his design, 27 Dec). A topic is a place or situation from his life (a matatu ride, the gym
// with Jesse, the market). It goes through four parts, from understanding to speaking, all reusing the same words
// ("narrow input": the same topic four times makes the words stick):
//   scene      a short, easy description to talk about with the tutor (Krashen's picture talk); <English> for gaps
//   story      a longer story in the same place, with questions
//   translate  sentences from his life on the topic, English → German (checked like any typed answer)
//   talk       a role-play: the tutor plays the driver / the stallholder / Jesse
// Every part can be opened on its own. A topic can be visited again: "more" writes a new set (story, translation,
// role-play) in the same scene, so common places get used many times.
//
// He asks for a topic in a few words, or lets the tutor pick: an older topic he hasn't seen for a few days (with a new
// set if he's done everything in it), else a new one the tutor chooses for him.
// Stored as files (one person, a few dozen topics): DE_DATA/topics/<id>.json, progress in DE_DATA/topics/state.json.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { json, MODEL } from "../llm.ts";
import { DE_DATA } from "./content.ts";
import { learnerProfile } from "./tutor.ts";

const DIR = join(DE_DATA, "topics");
const STATE = join(DIR, "state.json");
export const PARTS = ["scene", "story", "translate", "talk"] as const;
export type Part = (typeof PARTS)[number];

const Word = z.object({ de: z.string().describe("dictionary form: nouns with der/die/das"), en: z.string(),
  note: z.string().describe("nouns: pl. die …; verbs: regular, or the irregular forms with ⚠️") });
const Question = z.object({ q: z.string().describe("in easy German"), options: z.array(z.string()).describe("3 options, in German"),
  answer: z.number().int().describe("index of the right option") });
const TopicSet = z.object({
  story: z.object({
    title: z.string(),
    text: z.string().describe("8-12 short sentences, one per line, same place, reuses the scene's words, a small event or twist"),
    en: z.string().describe("the story in English, for checking"),
    questions: z.array(Question).describe("3 questions about the story"),
  }),
  translate: z.object({
    intro: z.string().describe("one line in English: the situation of the sentences"),
    items: z.array(z.object({ en: z.string().describe("an English sentence from HIS life on this topic"),
      answer: z.string().describe("a correct German model answer"), hint: z.string().describe("a short structure hint, e.g. 'Start with Gestern …'") }))
      .describe("4 sentences, easy to harder, with one literal-translation trap"),
  }),
  talk: z.object({
    role: z.string().describe("who the tutor plays, in German with article, e.g. 'der Matatu-Fahrer'"),
    roleEn: z.string(),
    goal: z.string().describe("in English: what he should get done in the conversation, e.g. 'Ask the price to town and pay'"),
    opener: z.string().describe("the role's first line, in easy German"),
  }),
});
const NewTopic = z.object({
  title: z.string().describe("German, short, e.g. 'Im Matatu'"),
  emoji: z.string().describe("one emoji"),
  placeEn: z.string().describe("the place or situation in English, a few words"),
  scene: z.object({
    text: z.string().describe("4-6 short, easy sentences in the present tense, one per line: what you'd see and hear there"),
    en: z.string().describe("the scene in English"),
    words: z.array(Word).describe("the 4-8 key words of the scene (new ones first)"),
  }),
  set: TopicSet,
});
export type TopicSet = z.infer<typeof TopicSet>;
export type Topic = Omit<z.infer<typeof NewTopic>, "set"> & { id: string; createdAt: string; request: string | null; sets: TopicSet[] };
type State = Record<string, { lastAt: string; done: Record<string, string> }>;

const read = <T,>(f: string, fallback: T): T => { try { return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) as T : fallback; } catch { return fallback; } };
const state = () => read<State>(STATE, {});
const saveState = (s: State) => { mkdirSync(DIR, { recursive: true }); writeFileSync(STATE, JSON.stringify(s, null, 1)); };

export function topic(id: string): Topic | null {
  if (!/^[a-z0-9-]+$/.test(id)) return null;
  return read<Topic | null>(join(DIR, `${id}.json`), null);
}
function save(t: Topic) { mkdirSync(DIR, { recursive: true }); writeFileSync(join(DIR, `${t.id}.json`), JSON.stringify(t, null, 1)); }

function all(): Topic[] {
  if (!existsSync(DIR)) return [];
  return readdirSync(DIR).filter((f) => f.endsWith(".json") && f !== "state.json").map((f) => topic(f.slice(0, -5))).filter((t): t is Topic => !!t);
}

/** Progress per topic: which parts of which set are done, and when it was last opened. */
const progress = (t: Topic, s: State) => {
  const done = s[t.id]?.done ?? {};
  const sets = t.sets.map((_, i) => Object.fromEntries(PARTS.map((p) => [p, !!done[`${i}:${p}`]])) as Record<Part, boolean>);
  return { lastAt: s[t.id]?.lastAt ?? null, sets };
};

/** The list for the Lesen & Hören tab: most recently used first, new ones on top. */
export function list() {
  const s = state();
  return all().map((t) => {
    const p = progress(t, s);
    const cur = p.sets.findIndex((x) => PARTS.some((k) => !x[k]));
    return { id: t.id, title: t.title, emoji: t.emoji, placeEn: t.placeEn, createdAt: t.createdAt, lastAt: p.lastAt,
      sets: t.sets.length, current: cur === -1 ? t.sets.length - 1 : cur, done: p.sets[cur === -1 ? t.sets.length - 1 : cur] };
  }).sort((a, b) => (b.lastAt ?? b.createdAt).localeCompare(a.lastAt ?? a.createdAt));
}

export function full(id: string) {
  const t = topic(id);
  if (!t) return null;
  return { ...t, progress: progress(t, state()) };
}

export function markDone(id: string, set: number, part: Part) {
  const s = state();
  const e = s[id] ?? { lastAt: new Date().toISOString(), done: {} };
  e.done[`${set}:${part}`] = new Date().toISOString();
  e.lastAt = new Date().toISOString();
  s[id] = e;
  saveState(s);
}
export function opened(id: string) {
  const s = state();
  s[id] = { lastAt: new Date().toISOString(), done: s[id]?.done ?? {} };
  saveState(s);
}

const RULES = `Rules for everything you write:
- Strictly in scope: only grammar the learner has been taught (see the profile). No grammar beyond it; if a natural
  sentence needs more, say it more simply.
- Easy German: short sentences, everyday words. At most 6 words he probably doesn't know yet, and every one of them goes
  into the scene's word list.
- Set it in HIS world when it fits: Kenya (Nairobi, matatus, markets), the gym with his friend Jesse, his brother,
  his German course; or a trip to a German-speaking country. Warm, a little humour in the events, never silly.
- Nouns in word lists with der/die/das and plural; verbs flagged (regular, or the irregular forms with ⚠️).`;

const system = () => `You write practice material for one learner of German, for the "Lesen & Hören" part of his app.
About the learner and what has been taught:
${learnerProfile()}

${RULES}`;

/** A new topic: from his request ("a matatu ride"), or the tutor's own choice when there is none. */
export async function create(request: string | null) {
  const existing = all().map((t) => `${t.title} (${t.placeEn})`);
  const out = await json({
    purpose: "de-topic",
    model: MODEL,
    effort: "medium",
    maxTokens: 6000,
    system: system(),
    schema: NewTopic,
    messages: [{ role: "user", content: `${request ? `He asked for this topic: "${request}".` : `Choose a topic yourself: a place or situation that
is useful for him right now (the lesson he's on, words he needs, his weak spots).`}
${existing.length ? `Topics he already has (don't repeat them${request ? " unless he asked for exactly that" : ""}): ${existing.join("; ")}` : ""}

Write the topic: the scene (to talk about with him), its key words, and the first set: a story in the same place with
3 questions, 4 sentences from his own life to translate, and a role-play (who you'll play, his goal, your first line).` }],
  });
  const base = out.title.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "thema";
  let id = base;
  for (let n = 2; topic(id); n++) id = `${base}-${n}`;
  const t: Topic = { id, createdAt: new Date().toISOString(), request, title: out.title, emoji: out.emoji, placeEn: out.placeEn, scene: out.scene, sets: [out.set] };
  save(t);
  opened(id);
  return full(id)!;
}

/** Another set in the same scene: a new story, new sentences, a new role-play. */
export async function more(id: string) {
  const t = topic(id);
  if (!t) return null;
  const set = await json({
    purpose: "de-topic-more",
    model: MODEL,
    effort: "medium",
    maxTokens: 4000,
    system: system(),
    schema: TopicSet,
    messages: [{ role: "user", content: `The topic "${t.title}" (${t.placeEn}). The scene:
${t.scene.text}
Its words: ${t.scene.words.map((w) => w.de).join(", ")}

Write a NEW set for this same scene, different from the earlier ones:
${t.sets.map((s, i) => `${i + 1}. story "${s.story.title}"; role-play: ${s.talk.roleEn}, ${s.talk.goal}`).join("\n")}
Reuse the scene's words. A new story (another event in the same place, 3 questions), 4 new sentences from his life to
translate, and a different role-play.` }],
  });
  t.sets.push(set);
  save(t);
  opened(id);
  return full(id)!;
}

/** "Pick for me": an older topic he hasn't opened for a few days (a new set if its current one is done), else a new one. */
export async function pick() {
  const s = state();
  const old = all().filter((t) => {
    const last = s[t.id]?.lastAt ?? t.createdAt;
    return Date.now() - Date.parse(last) > 3 * 86400_000;
  }).sort((a, b) => (s[a.id]?.lastAt ?? a.createdAt).localeCompare(s[b.id]?.lastAt ?? b.createdAt));
  // every other pick goes back to an old topic (if there is one): revisiting is the point of keeping them
  const revisit = old.length > 0 && Math.random() < 0.6;
  if (revisit) {
    const t = old[0];
    const p = progress(t, s);
    const finished = p.sets.every((x) => PARTS.every((k) => x[k]));
    if (finished) return { ...(await more(t.id))!, picked: "revisit" as const };
    opened(t.id);
    return { ...full(t.id)!, picked: "revisit" as const };
  }
  return { ...(await create(null)), picked: "new" as const };
}
