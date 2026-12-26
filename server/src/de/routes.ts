// HTTP routes for the German app (app-de/). Same server and same Tailscale-only access as Scroll Stack.
//   GET  /api/de/home                            the home screen: next step and its length, reviews due, last mistakes, A2 map
//   GET  /api/de/next?mode=normal|review|more|new   the next round (see next.ts for the mix rules; new = the next step)
//   POST /api/de/answer                          one answered card → answers, schedule, mistakes
//   POST /api/de/round-done                      a finished round → course position, concepts introduced, report
//   POST /api/de/check                           a free-typed answer checked by Haiku
//   GET  /api/de/words                           the whole word list for offline look-ups; POST /api/de/lookup logs a tap
//   POST /api/de/gloss                           a word not in the list, explained in its sentence (Haiku, cached)
//   (background) harvest.ts                      looked-up words, translations, questions → review cards, every 3 h
//   POST /api/de/translate                       hold to translate: a German text in English (Haiku, cached)
//   GET  /api/de/map                             progress per unit and per concept
//   GET/POST /api/de/settings                    review_only, new_share
//   POST /api/de/frag                            ask the tutor (? Frag); GET /api/de/threads, /api/de/threads/:id
//   POST /api/de/say                             a word or sentence read by a German voice (made once, then kept)
//   GET  /api/de/health                          content loads and validates (shows the error if not)
//   /de-media/*                                  audio from DE_DATA/media
import { mkdirSync } from "node:fs";
import fastifyStatic from "@fastify/static";
import type { FastifyInstance } from "fastify";
import { sql } from "../db/index.ts";
import { check } from "./check.ts";
import { content, DE_MEDIA } from "./content.ts";
import { next, settings } from "./next.ts";
import { home, syllabusView } from "./home.ts";
import { writeReport } from "./report.ts";
import { mistake, mistakeReviewed, introduce, schedule } from "./srs.ts";
import { words } from "./words.ts";
import { gloss } from "./gloss.ts";
import { translate } from "./translate.ts";
import { harvest } from "./harvest.ts";
import { ask, type Chip, thread, threads } from "./tutor.ts";
import { DeBudgetExceeded, say } from "./voice.ts";
import { BudgetExceeded } from "../llm.ts";

type Answer = {
  cardId: string; roundId: string; kind: "new" | "review" | "mistake" | "practice" | "redo";
  concept?: string; correct: boolean; given?: string; prompt: string; correctAnswer: string; mistakeId?: number; pool?: boolean;
};

export async function deRoutes(app: FastifyInstance) {
  mkdirSync(DE_MEDIA, { recursive: true });
  // looked-up words, translations and questions become review cards every few hours, even without a finished round
  if (process.env.DE_HARVEST !== "off") setInterval(() => { harvest().catch(() => {}); }, 3 * 3600_000).unref();
  await app.register(fastifyStatic, { root: DE_MEDIA, prefix: "/de-media/", decorateReply: false });

  app.get("/api/de/health", async (_req, reply) => {
    try {
      const c = content();
      return { ok: true, units: c.units.length, rounds: c.byRound.size, reviews: c.reviews.length, words: words().length };
    } catch (e) {
      return reply.code(500).send({ ok: false, error: String(e) });
    }
  });

  app.get<{ Querystring: { mode?: string } }>("/api/de/next", async (req) => {
    const m = req.query.mode;
    return next(m === "review" || m === "more" || m === "new" ? m : "normal");
  });

  app.get("/api/de/home", async () => home());

  app.post<{ Body: Answer }>("/api/de/answer", async (req, reply) => {
    const a = req.body;
    if (!a?.cardId || !a.roundId || typeof a.correct !== "boolean") return reply.code(400).send({ error: "bad answer" });
    const kind = a.kind === "redo" ? (a.mistakeId ? "mistake" : "review") : a.kind;
    await sql`INSERT INTO de_answers (card_id, round_id, concept, kind, correct, given)
      VALUES (${a.cardId}, ${a.roundId}, ${a.concept ?? null}, ${kind}, ${a.correct}, ${a.given ?? null})`;
    if (a.pool) await sql`UPDATE de_review_pool SET last_used = now(), uses = uses + 1 WHERE id = ${a.cardId}`;
    if (kind === "mistake" && a.mistakeId) await mistakeReviewed(a.mistakeId, a.correct);
    else if (kind === "review" && a.concept) await schedule("concept:" + a.concept, a.correct);
    // a miss anywhere except on a mistake's own review becomes a new mistake (that one just resets its streak)
    if (!a.correct && kind !== "mistake")
      await mistake({ cardId: a.cardId, concept: a.concept, prompt: a.prompt, given: a.given, correct: a.correctAnswer });
    return { ok: true };
  });

  app.post<{ Body: { roundId: string; kind: string } }>("/api/de/round-done", async (req) => {
    const { roundId, kind } = req.body ?? ({} as never);
    if (kind === "new") {
      const hit = content().byRound.get(roundId);
      if (hit) {
        await sql`INSERT INTO de_progress (round_id, unit) VALUES (${roundId}, ${hit.unit.unit}) ON CONFLICT DO NOTHING`;
        const concepts = new Set([...hit.unit.concepts, ...hit.round.cards.flatMap((c) => (c.concept ? [c.concept] : []))]);
        for (const c of concepts) await introduce(c);
      }
    }
    // a finished review scene: not again for a while (next.ts pickScene)
    const scene = /^scene~(.+)~\d+$/.exec(roundId ?? "")?.[1];
    if (scene) await sql`INSERT INTO de_scene_use (scene_id) VALUES (${scene})
      ON CONFLICT (scene_id) DO UPDATE SET last_used = now(), uses = de_scene_use.uses + 1`;
    await writeReport();
    harvest().catch(() => {}); // looked-up words and questions → review cards (throttled, in the background)
    return { ok: true };
  });

  app.post<{ Body: { prompt: string; answer: string[]; given: string; scope?: string } }>("/api/de/check", async (req, reply) => {
    const b = req.body;
    if (!b?.prompt || !Array.isArray(b.answer) || typeof b.given !== "string") return reply.code(400).send({ error: "bad request" });
    try {
      return await check(b);
    } catch (e) {
      app.log.error(e, "de check failed");
      return reply.code(503).send({ error: "couldn't check that right now" });
    }
  });

  app.get("/api/de/words", async () => words());
  app.post<{ Body: { word: string; sentence?: string } }>("/api/de/lookup", async (req) => {
    if (req.body?.word) await sql`INSERT INTO de_lookups (word, sentence) VALUES (${req.body.word.slice(0, 80)}, ${req.body.sentence?.slice(0, 600) ?? null})`;
    return { ok: true };
  });
  // a word that isn't in the word list: its meaning in this sentence (Haiku, kept after the first time)
  app.post<{ Body: { word: string; sentence?: string } }>("/api/de/gloss", async (req, reply) => {
    const w = req.body?.word?.trim();
    if (!w || w.length > 60) return reply.code(400).send({ error: "word missing" });
    try {
      return await gloss(w, req.body.sentence?.slice(0, 400));
    } catch (e) {
      app.log.error(e, "de gloss failed");
      return reply.code(503).send({ error: "couldn't look that up right now" });
    }
  });

  app.post<{ Body: { text: string } }>("/api/de/translate", async (req, reply) => {
    const t = req.body?.text?.trim();
    if (!t || t.length > 1200) return reply.code(400).send({ error: "text missing or too long" });
    try {
      const r = await translate(t);
      await sql`INSERT INTO de_translations (text, en) VALUES (${t}, ${r.en})`;
      return r;
    } catch (e) {
      app.log.error(e, "de translate failed");
      return reply.code(503).send({ error: "couldn't translate that right now" });
    }
  });

  app.get("/api/de/map", async () => {
    const c = content();
    const done = new Set((await sql`SELECT round_id FROM de_progress`).map((r) => r.round_id as string));
    const sched = await sql`SELECT key, due_at, step, reps, lapses FROM de_schedule WHERE key LIKE 'concept:%'`;
    const open = await sql`SELECT concept, count(*)::int AS n FROM de_mistakes WHERE NOT resolved AND concept IS NOT NULL GROUP BY concept`;
    const openBy = new Map(open.map((o) => [o.concept as string, o.n as number]));
    return {
      units: c.units.map((u) => ({ unit: u.unit, title: u.title, lesson: u.lesson, rounds: u.rounds.length,
        done: u.rounds.filter((r) => done.has(r.id)).length })),
      syllabus: await syllabusView(),
      concepts: sched.map((s) => ({ concept: (s.key as string).slice(8), dueAt: s.due_at, step: s.step, reps: s.reps,
        lapses: s.lapses, openMistakes: openBy.get((s.key as string).slice(8)) ?? 0 })),
    };
  });

  app.post<{ Body: { threadId?: number; cardId?: string; body?: string; chip?: Chip; clientId?: string } }>("/api/de/frag", async (req, reply) => {
    const b = req.body ?? {};
    const chips = ["anders", "warum", "schwer", "mehr", "laptop", "hae"];
    if (!b.body?.trim() && !(b.chip && chips.includes(b.chip))) return reply.code(400).send({ error: "ask something or pick a chip" });
    try {
      return await ask({ threadId: b.threadId, cardId: b.cardId ?? null, body: b.body?.slice(0, 2000), chip: b.chip, clientId: b.clientId });
    } catch (e) {
      app.log.error(e, "de frag failed");
      if (e instanceof BudgetExceeded) return reply.code(503).send({ error: "The monthly AI budget is used up. Save the question for the laptop instead." });
      return reply.code(503).send({ error: "The tutor couldn't answer right now. Try again in a moment." });
    }
  });
  app.get("/api/de/threads", async () => threads());
  app.get<{ Params: { id: string } }>("/api/de/threads/:id", async (req) => thread(Number(req.params.id)));

  app.post<{ Body: { text: string; voice?: string } }>("/api/de/say", async (req, reply) => {
    const t = req.body?.text?.trim();
    if (!t || t.length > 300) return reply.code(400).send({ error: "text missing or too long" });
    try {
      return { url: `/de-media/${await say(t, req.body.voice === "M" ? "M" : "F")}` };
    } catch (e) {
      if (e instanceof DeBudgetExceeded || e instanceof BudgetExceeded) return reply.code(503).send({ error: "voice budget used up this month" });
      app.log.error(e, "de say failed");
      return reply.code(503).send({ error: "couldn't make the audio" });
    }
  });

  app.get("/api/de/settings", async () => settings());
  app.post<{ Body: { reviewOnly?: boolean; newShare?: number } }>("/api/de/settings", async (req) => {
    const b = req.body ?? {};
    if (typeof b.reviewOnly === "boolean")
      await sql`INSERT INTO de_settings (key, value) VALUES ('review_only', ${sql.json(b.reviewOnly)}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
    if (typeof b.newShare === "number" && b.newShare >= 0.1 && b.newShare <= 0.7)
      await sql`INSERT INTO de_settings (key, value) VALUES ('new_share', ${sql.json(b.newShare)}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
    return settings();
  });
}
