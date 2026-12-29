// Builds the next round for the German course. No daily limit: the phone asks for the next round whenever the
// previous one is done, for as long as the break lasts. What this decides is the *mix*:
//
//   - New material is a share of the day's cards (de_settings.new_share, default 35%), not a fixed amount, so a long
//     session also means more progress.
//   - Accuracy brake: once 5+ new cards were answered today and fewer than 80% were right, new material pauses
//     (review rounds until accuracy recovers). Tired or overloaded → more practice, automatically.
//   - Overload: more than 40 reviews due (e.g. after a break) → reviews first, no new material.
//   - "Nur Wiederholung" (review_only) and "Mehr Neues" (mode=more) override the mix.
//   - Every new round opens with one due review if there is one: an easy, familiar first card.
//
// Review scenes first: a situation from content/scenes with cards on several due concepts (like a book section),
// unless 3+ mistakes are waiting, which get a quick-fix round of single cards. A scene doesn't come back within 36 h.
// Review cards: open mistakes first (oldest first), then due concepts. A review is always a card from the review pool
// for that concept (a new sentence), least recently used. Only when the pool has nothing for a concept does the
// original card come back (marked redo), and the report flags that the pool needs more for it.
// Typing ladder: once a concept is past its first two reviews (step 2+), typed cards (gap, type) are picked first.
// With nothing due, "practice" rounds revisit recently learned concepts early, and when even that is empty the
// round is new material (or "done" when the course content runs out).
import { sql } from "../db/index.ts";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { type Card, content, DE_MEDIA, minutes, type ReviewScene, type Round, type Scene, type Unit } from "./content.ts";
import { dialogue, dialogueFile } from "./voice.ts";

export const TZ = process.env.DE_TZ ?? "Africa/Nairobi";
const ROUND_SIZE = 5;
const OVERLOAD = 40;
const BRAKE = { minAnswers: 5, accuracy: 0.8 };

export type Served = Card & { meta: { kind: "new" | "review" | "mistake" | "practice" | "redo"; mistakeId?: number; pool?: boolean } };
export type NextRound = {
  id: string;
  kind: "new" | "review" | "practice" | "done";
  title: string;
  unit?: string;
  scene?: Scene;
  cards: Served[];
  /** where a new round sits in its book section: step n of m, minutes, the section's goals (on its first step) */
  step?: StepInfo;
  /** rough minutes for the whole round */
  minutes: number;
  status: { newToday: number; reviewToday: number; newAccuracy: number | null; due: number; reason: string;
    position: { unit: string | null; title: string | null; done: number; total: number } };
};

export type StepInfo = { label: string; title: string; no: number; of: number; lesson: number; section: string;
  sectionTitle: string; minutes: number; cards: number; goals: string[]; roundId: string;
  /** the lesson's title and the section's book pages (Motive: intro page, then A/B/C double pages, then the summary) */
  lessonTitle: string; pages: number[] };

/** Book pages of a section: the lesson's first page + 1 (A), + 3 (B), + 5 (C) as a double page; the test = the summary page. */
export function sectionPages(lesson: number, section: string): number[] {
  const l = content().syllabus?.lessons.find((x) => x.lesson === lesson);
  const off: Record<string, number> = { A: 1, B: 3, C: 5 };
  if (!l?.page) return [];
  if (section === "Test") return [l.page + 7];
  return off[section] !== undefined ? [l.page + off[section], l.page + off[section] + 1] : [];
}

/** The steps of a book section: every round of the units with the same lesson + section, in course order. */
export function stepInfo(unit: Unit, round: Round): StepInfo {
  const steps = content().units.filter((u) => u.lesson === unit.lesson && u.section === unit.section).flatMap((u) => u.rounds);
  const no = steps.findIndex((r) => r.id === round.id) + 1;
  const first = content().units.find((u) => u.lesson === unit.lesson && u.section === unit.section)!;
  return { label: round.step ?? "Schritt", title: round.title ?? unit.title, no, of: steps.length, lesson: unit.lesson,
    section: unit.section, sectionTitle: first.title, minutes: minutes(round.cards), cards: round.cards.length,
    goals: no === 1 ? first.goals : [], roundId: round.id,
    lessonTitle: content().syllabus?.lessons.find((l) => l.lesson === unit.lesson)?.title ?? unit.title,
    pages: sectionPages(unit.lesson, unit.section) };
}

let poolStamp = "";
/** Review cards written on the laptop (content/reviews) go into de_review_pool, which also tracks their use. */
export async function syncPool() {
  const c = content();
  if (c.stamp === poolStamp) return;
  for (const card of c.reviews)
    await sql`INSERT INTO de_review_pool (id, concept, card, source) VALUES (${card.id}, ${card.concept!}, ${sql.json(card as never)}, 'claude')
      ON CONFLICT (id) DO UPDATE SET concept = EXCLUDED.concept, card = EXCLUDED.card`;
  poolStamp = c.stamp;
}

export async function settings() {
  const rows = await sql`SELECT key, value FROM de_settings`;
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { reviewOnly: s.review_only === true, newShare: typeof s.new_share === "number" ? s.new_share : 0.35 };
}

async function today() {
  const [r] = await sql`
    SELECT count(*) FILTER (WHERE kind = 'new')::int AS new_n,
           count(*) FILTER (WHERE kind = 'new' AND correct)::int AS new_right,
           count(*) FILTER (WHERE kind <> 'new')::int AS review_n
    FROM de_answers WHERE answered_at >= date_trunc('day', now() AT TIME ZONE ${TZ}) AT TIME ZONE ${TZ}`;
  return { newN: r.new_n as number, newRight: r.new_right as number, reviewN: r.review_n as number };
}

export async function position(): Promise<{ next: { unit: Unit; round: Round } | null; done: number; total: number }> {
  const c = content();
  const done = new Set((await sql`SELECT round_id FROM de_progress`).map((r) => r.round_id as string));
  const all = c.units.flatMap((u) => u.rounds.map((r) => ({ unit: u, round: r })));
  const next = all.find((x) => !done.has(x.round.id)) ?? null;
  return { next, done: all.filter((x) => done.has(x.round.id)).length, total: all.length };
}

/** One review card for a schedule key, or null when nothing fits. */
// Review cards must be answerable: a round of only a "Neue Wörter" card recorded nothing, so its concept stayed due and
// "another round" served it again and again (his screen recording, 29 Dec: W.ander, whose only pool card was a words
// card from a look-up).
const UNGRADED = new Set(["words", "info", "pattern"]);
const gradable = (c: Card) => !UNGRADED.has(c.type) && !((c.type === "clip" || c.type === "read") && !c.ask);
/** The card as something to answer: a words card becomes "Auf Deutsch: <English>" → he types the German. */
function asQuestion(c: Card): Card | null {
  if (gradable(c)) return c;
  if (c.type !== "words" || !c.words.length) return null;
  const w = c.words[0];
  return { id: `${c.id}-q`, type: "type", concept: c.concept, prompt: `Auf Deutsch: „${w.en}"`, answer: [w.de],
    explain: w.note ? `${w.de}: ${w.note}` : undefined } as Card;
}

/** A due key's card, or null. A concept with nothing answerable at all is moved a day on, so it can't block reviews. */
async function serveDue(key: string, exclude: Set<string>) {
  const card = await reviewCard(key, exclude);
  if (card || !key.startsWith("concept:")) return card;
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM de_review_pool WHERE concept = ${key.slice(8)}`;
  if (n === 0) await sql`UPDATE de_schedule SET due_at = now() + interval '1 day' WHERE key = ${key}`;
  return null;
}

export async function reviewCard(key: string, excludeIds: Set<string>): Promise<Served | null> {
  let concept: string | null = null;
  let mistakeId: number | undefined;
  let originalId: string | null = null;
  if (key.startsWith("concept:")) concept = key.slice(8);
  else {
    mistakeId = Number(key.slice(8));
    const [m] = await sql`SELECT concept, card_id FROM de_mistakes WHERE id = ${mistakeId} AND NOT resolved`;
    if (!m) return null;
    concept = m.concept;
    originalId = m.card_id;
  }
  const kind = mistakeId ? "mistake" : "review";
  if (concept) {
    const [st] = await sql`SELECT step FROM de_schedule WHERE key = ${"concept:" + concept}`;
    const typedFirst = (st?.step ?? 0) >= 2;
    // a card not seen for a day comes before one seen today, whatever its type
    const rows = await sql`SELECT id, card FROM de_review_pool WHERE concept = ${concept}
      ORDER BY (last_used IS NOT NULL AND last_used > now() - interval '20 hours'),
        ${typedFirst ? sql`(card->>'type' IN ('gap', 'type')) DESC,` : sql``} last_used NULLS FIRST, uses, random() LIMIT 10`;
    // never the very card that was answered wrong, and not twice in one round
    for (const r of rows) {
      if (r.id === originalId || excludeIds.has(r.id)) continue;
      const q = asQuestion(r.card as Card);
      if (q && !excludeIds.has(q.id)) return { ...q, meta: { kind, mistakeId, pool: q.id === r.id } };
    }
  }
  // nothing in the pool: bring the original card back (a unit card or a pool card)
  const id = originalId;
  if (!id || excludeIds.has(id)) return null;
  const c = content();
  for (const { round } of c.byRound.values()) {
    const card = round.cards.find((x) => x.id === id);
    const q = card && asQuestion(card);
    if (q) return { ...q, meta: { kind: "redo", mistakeId } };
  }
  const [p] = await sql`SELECT card FROM de_review_pool WHERE id = ${id}`;
  const q = p && asQuestion(p.card as Card);
  return q ? { ...q, meta: { kind: "redo", mistakeId, pool: q.id === id } } : null;
}

async function dueKeys(limit: number) {
  // mistakes before concepts, then oldest first
  return (await sql`SELECT key FROM de_schedule WHERE due_at <= now()
    ORDER BY (key LIKE 'mistake:%') DESC, due_at LIMIT ${limit}`).map((r) => r.key as string);
}

async function reviewCards(n: number, exclude = new Set<string>()) {
  const out: Served[] = [];
  for (const key of await dueKeys(n * 3)) {
    if (out.length >= n) break;
    const card = await serveDue(key, exclude);
    if (card) { out.push(card); exclude.add(card.id); }
  }
  return out;
}

/** Due concepts no review scene covers (looked-up words like W.verdienen), due for 12+ hours: scenes never serve them,
 *  so they waited for days while the due count stood still (his report, 28 Dec). Oldest first. */
async function orphanKeys(limit: number) {
  const covered = new Set(content().scenes.flatMap((sc) => sc.concepts.map((c) => "concept:" + c)));
  const rows = await sql`SELECT key FROM de_schedule WHERE key LIKE 'concept:%' AND due_at <= now() - interval '12 hours'
    ORDER BY due_at LIMIT 300`;
  return rows.map((r) => r.key as string).filter((k) => !covered.has(k)).slice(0, limit);
}

/** Extra practice when nothing is due (the review session goes on as long as he likes: his wish, 29 Dec): concepts
 *  that aren't due, weakest first (most lapses, then the lowest step), skipping ones practised in the last 2 hours,
 *  and some randomness so long sessions don't loop over the same few. */
async function practiceCards(n: number, exclude = new Set<string>()) {
  // practice doesn't move lapses, so "weakest first" alone served the same few every round: skip concepts he answered
  // in the last 3 hours
  // and practice answers count too (the last 7 days): each right one makes a concept look less weak, each wrong one
  // weaker, so a concept he has since mastered stops coming back just for old lapses
  const keys = (await sql`SELECT s.key FROM de_schedule s
      LEFT JOIN (SELECT 'concept:' || concept AS key, count(*) FILTER (WHERE correct)::int AS right_n,
          count(*) FILTER (WHERE NOT correct)::int AS wrong_n
        FROM de_answers WHERE kind = 'practice' AND concept IS NOT NULL AND answered_at > now() - interval '7 days'
        GROUP BY concept) p ON p.key = s.key
    WHERE s.key LIKE 'concept:%' AND s.due_at > now()
      AND s.key NOT IN (SELECT 'concept:' || concept FROM de_answers WHERE concept IS NOT NULL AND answered_at > now() - interval '3 hours')
    ORDER BY s.lapses + coalesce(p.wrong_n, 0) - 0.5 * coalesce(p.right_n, 0) DESC, s.step, random()
    LIMIT ${n * 3}`).map((r) => r.key as string);
  const out: Served[] = [];
  for (const key of keys) {
    if (out.length >= n) break;
    const card = await reviewCard(key, exclude);
    if (card) { out.push({ ...card, meta: { ...card.meta, kind: "practice" } }); exclude.add(card.id); }
  }
  return out;
}

/** The best review scene: every concept already introduced, most of them due (or, for practice, not due), not used
 *  in the last 36 h (72 h for practice), least used on ties. */
async function pickScene(practice: boolean): Promise<ReviewScene | null> {
  const scenes = content().scenes;
  if (!scenes.length) return null;
  const sched = await sql`SELECT substr(key, 9) AS concept, due_at <= now() AS due FROM de_schedule WHERE key LIKE 'concept:%'`;
  const known = new Set(sched.map((r) => r.concept as string));
  const want = new Set(sched.filter((r) => (practice ? !r.due : r.due)).map((r) => r.concept as string));
  if (!practice)
    for (const r of await sql`SELECT m.concept FROM de_schedule s JOIN de_mistakes m ON s.key = 'mistake:' || m.id
        WHERE s.due_at <= now() AND NOT m.resolved AND m.concept IS NOT NULL`) want.add(r.concept as string);
  const used = new Map((await sql`SELECT scene_id, last_used, uses FROM de_scene_use`).map((r) => [r.scene_id as string, r]));
  const cutoff = Date.now() - (practice ? 72 : 36) * 3600_000;
  let best: ReviewScene | null = null;
  let bestScore = 0;
  for (const sc of scenes) {
    const u = used.get(sc.id);
    if (u && new Date(u.last_used).getTime() > cutoff) continue;
    if (!sc.concepts.every((c) => known.has(c))) continue;
    const score = sc.concepts.filter((c) => want.has(c)).length;
    const fewerUses = best && (u?.uses ?? 0) < (used.get(best.id)?.uses ?? 0);
    if (score > bestScore || (score > 0 && score === bestScore && fewerUses)) { best = sc; bestScore = score; }
  }
  return best;
}

const sceneRound = (sc: ReviewScene, kind: "review" | "practice", status: NextRound["status"]): NextRound => ({
  id: `scene~${sc.id}~${Date.now()}`, kind, title: sc.title, scene: sc.scene, status, minutes: minutes(sc.cards),
  cards: sc.cards.map((c) => ({ ...c, meta: { kind } })),
});

/** Generated dialogues: point the card at its mp3 when it exists; otherwise start making it and serve the text only. */
export function withAudio(cards: Served[]): Served[] {
  return cards.map((c) => {
    if (c.type !== "clip" || c.audio || !c.lines?.length) return c;
    const file = dialogueFile(c.lines);
    if (existsSync(join(DE_MEDIA, "tts", file))) return { ...c, audio: `tts/${file}` };
    dialogue(c.lines).catch((e) => console.warn("de dialogue audio failed", c.id, String(e)));
    return c;
  });
}

/** A scene told as a dialogue gets its generated audio the same way as a clip card. */
export function sceneAudio(sc: Scene | undefined): Scene | undefined {
  if (!sc || sc.audio || !sc.lines?.length) return sc;
  const file = dialogueFile(sc.lines);
  if (existsSync(join(DE_MEDIA, "tts", file))) return { ...sc, audio: `tts/${file}` };
  dialogue(sc.lines).catch((e) => console.warn("de scene audio failed", sc.title, String(e)));
  return sc;
}

export type Mode = "normal" | "review" | "more" | "new";

/** `size`: cards in a review/practice round (the review session asks for ~10: his wish, 29 Dec; default 5). */
export async function next(mode: Mode = "normal", size = ROUND_SIZE): Promise<NextRound> {
  const r = await nextRaw(mode, Math.max(3, Math.min(12, Math.round(size) || ROUND_SIZE)));
  return { ...r, minutes: r.minutes ?? minutes(r.cards), scene: sceneAudio(r.scene), cards: withAudio(r.cards) };
}

/** What the mix suggests now: new material or reviews, and why (also used by the home screen). */
export async function plan(mode: Mode = "normal") {
  await syncPool();
  const [s, t, pos, [{ due }]] = await Promise.all([settings(), today(), position(),
    sql`SELECT count(*)::int AS due FROM de_schedule WHERE due_at <= now()`]);
  const accuracy = t.newN ? t.newRight / t.newN : null;
  const total = t.newN + t.reviewN;
  const share = total ? t.newN / total : 0;
  let reason: string;
  let wantNew: boolean;
  if (mode === "review" || s.reviewOnly) { wantNew = false; reason = "review only"; }
  else if (!pos.next) { wantNew = false; reason = "no new content yet"; }
  else if (mode === "more" || mode === "new") { wantNew = true; reason = mode === "new" ? "new step (your choice)" : "more new (your choice)"; }
  else if (due > OVERLOAD) { wantNew = false; reason = `catching up: ${due} reviews due`; }
  else if (accuracy !== null && t.newN >= BRAKE.minAnswers && accuracy < BRAKE.accuracy) {
    wantNew = false; reason = `accuracy brake: ${Math.round(accuracy * 100)}% on today's new cards`;
  } else if (total > 0 && share > s.newShare && due > 0) { wantNew = false; reason = "mix: review turn"; }
  else { wantNew = true; reason = "mix: new turn"; }

  return { s, t, pos, due: due as number, accuracy, wantNew, reason };
}

async function nextRaw(mode: Mode, size = ROUND_SIZE): Promise<Omit<NextRound, "minutes"> & { minutes?: number }> {
  const { s, t, pos, due, accuracy, wantNew, reason } = await plan(mode);
  const status = (r: string) => ({ newToday: t.newN, reviewToday: t.reviewN, newAccuracy: accuracy, due, reason: r,
    position: { unit: pos.next?.unit.unit ?? null, title: pos.next?.unit.title ?? null, done: pos.done, total: pos.total } });

  if (!wantNew) {
    const [{ m }] = await sql`SELECT count(*)::int AS m FROM de_schedule WHERE key LIKE 'mistake:%' AND due_at <= now()`;
    // overdue words no scene covers come first, topped up with the other due cards
    const orphans = await orphanKeys(size * 2);
    if (m < 3 && orphans.length >= 2) {
      const ex = new Set<string>();
      const cards: Served[] = [];
      for (const key of orphans) {
        if (cards.length >= size) break;
        const c = await serveDue(key, ex);
        if (c) { cards.push(c); ex.add(c.id); }
      }
      if (cards.length >= 2) {
        cards.push(...await reviewCards(size - cards.length, ex));
        return { id: `rev-${Date.now()}`, kind: "review", title: "Wiederholung", cards, status: status(reason + "; overdue words") };
      }
    }
    if (m < 3) {
      const sc = await pickScene(false);
      if (sc) return sceneRound(sc, "review", status(reason + "; scene"));
    }
    const cards = await reviewCards(size);
    if (cards.length) return { id: `rev-${Date.now()}`, kind: "review", title: "Wiederholung", cards, status: status(reason) };
    const psc = await pickScene(true);
    if (psc) return sceneRound(psc, "practice", status(reason + "; nothing due, practice scene"));
    const practice = await practiceCards(size - 1);
    if (practice.length) return { id: `prac-${Date.now()}`, kind: "practice", title: "Übung", cards: practice, status: status(reason + "; nothing due, practice") };
    if (!pos.next || mode === "review" || s.reviewOnly)
      return { id: `done-${Date.now()}`, kind: "done", title: "Alles erledigt", cards: [], status: status(reason + "; nothing to review") };
  }
  const { unit, round } = pos.next!;
  // a warm-up review only on ordinary rounds; a step chosen on the home screen starts straight with its content
  const warm = mode === "new" ? [] : await reviewCards(1, new Set(round.cards.map((c) => c.id)));
  const cards: Served[] = [...warm, ...round.cards.map((c) => ({ ...c, meta: { kind: "new" as const } }))];
  return { id: round.id, kind: "new", title: round.title ?? unit.title, unit: unit.unit, scene: round.scene, cards,
    step: stepInfo(unit, round), minutes: minutes(cards), status: status(wantNew ? reason : reason + "; nothing to review, so new") };
}
