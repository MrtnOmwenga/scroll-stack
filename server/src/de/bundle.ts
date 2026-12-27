// The offline bundle (GET /api/de/bundle): everything the phone needs to keep learning for about two weeks while the PC
// is off (power cuts, no internet at home). The phone downloads it whenever the PC answers and serves rounds from it
// when it doesn't (app-de/src/lib/bundle.ts). Answers made from it go through the phone's outbox, so the schedule here
// catches up once the PC is back.
//
//   steps    every not-yet-done round of the written units, in course order, shaped like /api/de/next's "new" rounds
//            (step info, scene, generated dialogue audio), without the warm-up review (those are in `reviews`)
//   reviews  review rounds made ahead, in the order they'd come:
//            - open mistakes and concepts due in the next 14 days (oldest due first), one pool card each, and a second
//              card for concepts on the first two ladder steps (1 d / 3 d: they'd come back within the window), 5 a round
//            - review scenes whose concepts are all known, not used in the last 36 h, the most due concepts first
//            - pool cards for the concepts the bundled steps introduce: each such round `needs` its step, so the phone
//              only serves it once that step was done offline
//            Simpler than replaying the scheduler for 14 days on the phone, and close enough: each pool card is used at
//            most once in a bundle, and a fresh bundle is made as soon as the PC is back.
//   words    the word list (tap-to-look-up)
//   media    files the bundled rounds and words point at (book tracks are downloaded whole, only the ones used here)
//   check    the answer checker's prompt, schema and models (check.ts), for direct checks from the phone
//   home     the home screen as of now (syllabus, last mistakes), the base of the phone's offline home screen
import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { sql } from "../db/index.ts";
import { CAPS, HAIKU, MODEL, spentThisMonth } from "../llm.ts";
import { SYSTEM, VERDICT_SCHEMA } from "./check.ts";
import { content, DE_MEDIA, minutes, type Card, type Scene } from "./content.ts";
import { home } from "./home.ts";
import { type NextRound, reviewCard, sceneAudio, type Served, stepInfo, syncPool, withAudio } from "./next.ts";
import { words } from "./words.ts";

const DAYS = 14;
const ROUND_SIZE = 5;
const MAX_REVIEW_CARDS = 150; // ~30 rounds: more than two weeks of reviews at his pace
const MAX_SCENES = 8;

export type BundleRound = NextRound & { /** a step round id that must be done (offline) before this round is served */ needs?: string;
  /** when the round's first card falls due (ISO); rounds not yet due are served only when nothing else is left */ dueAt?: string };

const status = (reason: string): NextRound["status"] => ({ newToday: 0, reviewToday: 0, newAccuracy: null, due: 0, reason,
  position: { unit: null, title: null, done: 0, total: 0 } });

/** Media paths a card or scene points at (audio, pictures). */
function mediaOf(x: Card | Scene, out: Set<string>) {
  const o = x as { audio?: string; image?: string };
  if (o.audio && !o.audio.startsWith("http")) out.add(o.audio);
  if (o.image && !o.image.startsWith("http")) out.add(o.image);
}

const chunk = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

export async function bundle() {
  await syncPool();
  const c = content();
  const done = new Set((await sql`SELECT round_id FROM de_progress`).map((r) => r.round_id as string));
  const stamp = Date.now();

  // --- new material: every step not done yet, in course order
  const steps: BundleRound[] = [];
  for (const unit of c.units)
    for (const round of unit.rounds) {
      if (done.has(round.id)) continue;
      const cards = withAudio(round.cards.map((x) => ({ ...x, meta: { kind: "new" as const } })));
      steps.push({ id: round.id, kind: "new", title: round.title ?? unit.title, unit: unit.unit, scene: sceneAudio(round.scene),
        cards, step: stepInfo(unit, round), minutes: minutes(cards), status: status("offline bundle: new step") });
    }

  // --- reviews: due within the window, mistakes first, then by due date
  const used = new Set<string>(); // pool cards already in the bundle
  const sched = await sql`SELECT key, due_at, step FROM de_schedule WHERE due_at <= now() + ${DAYS + " days"}::interval
    ORDER BY (key LIKE 'mistake:%') DESC, due_at`;
  const picked: { card: Served; due: string }[] = [];
  for (const s of sched) {
    if (picked.length >= MAX_REVIEW_CARDS) break;
    const times = (s.key as string).startsWith("concept:") && (s.step as number) <= 1 ? 2 : 1;
    for (let i = 0; i < times; i++) {
      const card = await reviewCard(s.key as string, used);
      if (!card) break;
      used.add(card.id);
      picked.push({ card, due: new Date(s.due_at).toISOString() });
    }
  }
  // grouped in due order (mistakes stay up front), 5 a round
  const reviews: BundleRound[] = chunk(picked, ROUND_SIZE).map((g, i) => ({
    id: `rev-b${stamp}-${i}`, kind: "review", title: "Wiederholung", cards: withAudio(g.map((x) => x.card)),
    minutes: minutes(g.map((x) => x.card)), status: status("offline bundle: review"),
    dueAt: g.map((x) => x.due).sort()[0],
  }));

  // review scenes: all concepts known, not used lately; most concepts due in the window first, least used on ties
  const known = new Map((await sql`SELECT substr(key, 9) AS concept, due_at FROM de_schedule WHERE key LIKE 'concept:%'`)
    .map((r) => [r.concept as string, new Date(r.due_at).getTime()]));
  const sceneUse = new Map((await sql`SELECT scene_id, last_used, uses FROM de_scene_use`).map((r) => [r.scene_id as string, r]));
  const horizon = Date.now() + DAYS * 86400_000;
  const cutoff = Date.now() - 36 * 3600_000;
  const scenes = c.scenes
    .filter((sc) => sc.concepts.every((k) => known.has(k)))
    .filter((sc) => { const u = sceneUse.get(sc.id); return !u || new Date(u.last_used).getTime() <= cutoff; })
    .map((sc) => ({ sc, score: sc.concepts.filter((k) => known.get(k)! <= horizon).length, uses: (sceneUse.get(sc.id)?.uses as number) ?? 0,
      due: Math.min(...sc.concepts.map((k) => known.get(k)!)) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.uses - b.uses)
    .slice(0, MAX_SCENES);
  for (const { sc, due } of scenes) {
    const cards = withAudio(sc.cards.map((x) => ({ ...x, meta: { kind: "review" as const } })));
    // the id format round-done knows ("scene~<id>~<n>"), so the scene's use is recorded when the answers arrive
    reviews.push({ id: `scene~${sc.id}~${stamp}`, kind: "review", title: sc.title, scene: sceneAudio(sc.scene), cards,
      minutes: minutes(cards), status: status("offline bundle: review scene"), dueAt: new Date(Math.max(due, Date.now())).toISOString() });
  }

  // concepts the bundled steps introduce: their first review, once the step is done on the phone
  const firstSteps = new Map<string, string>(); // concept → the first step round that teaches it
  for (const s of steps) {
    const unit = c.byRound.get(s.id)!.unit;
    for (const k of [...unit.concepts, ...s.cards.flatMap((x) => (x.concept ? [x.concept] : []))])
      if (!known.has(k) && !firstSteps.has(k)) firstSteps.set(k, s.id);
  }
  const order = new Map(steps.map((s, i) => [s.id, i]));
  const fresh: { card: Served; step: string }[] = [];
  for (const [k, step] of firstSteps) {
    if (picked.length + fresh.length >= MAX_REVIEW_CARDS) break;
    const card = await reviewCard("concept:" + k, used);
    if (!card) continue;
    used.add(card.id);
    fresh.push({ card, step });
  }
  chunk(fresh, ROUND_SIZE).forEach((g, i) => {
    // the round waits for the latest step among its cards
    const needs = g.map((x) => x.step).sort((a, b) => order.get(a)! - order.get(b)!).at(-1)!;
    reviews.push({ id: `rev-b${stamp}-n${i}`, kind: "review", title: "Wiederholung", cards: withAudio(g.map((x) => x.card)),
      minutes: minutes(g.map((x) => x.card)), status: status("offline bundle: first review of new concepts"), needs });
  });

  // --- media the bundled rounds and the word list point at (only files that exist; missing dialogue audio is being made
  // by withAudio and comes with the next bundle)
  const paths = new Set<string>();
  for (const r of [...steps, ...reviews]) {
    if (r.scene) mediaOf(r.scene, paths);
    for (const x of r.cards) mediaOf(x, paths);
    for (const n of r.step?.pages ?? []) paths.add(`img/book/S${n}.webp`); // the "Buch S." pages in the tutor chat
  }
  const wordList = words();
  for (const w of wordList) if (w.pic?.startsWith("img/")) paths.add(w.pic);
  const media = [...paths].flatMap((p) => {
    const f = join(DE_MEDIA, p);
    return !p.includes("..") && existsSync(f) ? [{ path: p, size: statSync(f).size }] : [];
  });

  const spent = await spentThisMonth("anthropic");
  const body = {
    steps, reviews, words: wordList, media,
    check: { system: SYSTEM, schema: VERDICT_SCHEMA, haiku: HAIKU, model: MODEL,
      effort: "low" as const, maxTokens: 2000, allowed: spent < CAPS.anthropic },
    home: await home(),
  };
  const version = createHash("sha1").update(JSON.stringify({ ...body, home: null })).digest("hex").slice(0, 12);
  return { version, generatedAt: new Date(stamp).toISOString(), days: DAYS, ...body };
}
