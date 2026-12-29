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
//   POST /api/de/frag                            ask the tutor (main: the one continuous chat); GET /api/de/main = its last messages
//                                                (GET /api/de/threads, /api/de/threads/:id: the old per-card threads)
//   GET/POST /api/de/topics, GET /api/de/topics/:id, POST …/:id/more, …/:id/done   Lesen & Hören topics (topics.ts)
//   POST /api/de/say                             a word or sentence read by a German voice (made once, then kept)
//   GET  /api/de/health                          content loads and validates (shows the error if not)
//   /de-media/*                                  audio from DE_DATA/media
//   GET  /api/de/bundle                          the offline bundle: steps, reviews made ahead, words, media list (bundle.ts)
//   GET  /api/de/ping                            is the PC there? (the phone's 4 s reachability check)
//   GET  /api/de/phone-key                       the API key, for the phone's direct checks while the PC is off (LAN/Tailscale only)
//   POST /api/de/phone-usage                     what a direct check from the phone cost, for the monthly budget
// Answers and finished rounds carry a client id (seen.ts), so the outbox resending one never counts it twice, and the
// time they were made (`at`), so answers sent later from the outbox land on the right day.
import { mkdirSync } from "node:fs";
import fastifyStatic from "@fastify/static";
import type { FastifyInstance } from "fastify";
import { sql } from "../db/index.ts";
import { check } from "./check.ts";
import { topUp } from "./pool.ts";
import { content, DE_MEDIA } from "./content.ts";
import { next, settings } from "./next.ts";
import { home, syllabusView } from "./home.ts";
import { writeReport } from "./report.ts";
import { mistake, mistakeReviewed, introduce, schedule } from "./srs.ts";
import { words } from "./words.ts";
import { gloss } from "./gloss.ts";
import { translate } from "./translate.ts";
import { harvest } from "./harvest.ts";
import { ask, type Chip, mainMessages, thread, threads } from "./tutor.ts";
import { DeBudgetExceeded, say, timesFor } from "./voice.ts";
import { BudgetExceeded, record } from "../llm.ts";
import { bundle } from "./bundle.ts";
import { create as createTopic, full as fullTopic, list as listTopics, markDone as topicDone, more as moreTopic, opened as topicOpened, PARTS, pick as pickTopic, type Part } from "./topics.ts";
import { claim, release, stored } from "./seen.ts";

type Answer = {
  cardId: string; roundId: string; kind: "new" | "review" | "mistake" | "practice" | "redo";
  concept?: string; correct: boolean; given?: string; prompt: string; correctAnswer: string; mistakeId?: number; pool?: boolean;
  clientId?: string; at?: string;
};

/** A review scene was used now (a second call within 2 hours is the same sitting: no extra use). */
const sceneUsed = (id: string) => sql`INSERT INTO de_scene_use (scene_id) VALUES (${id})
  ON CONFLICT (scene_id) DO UPDATE SET last_used = now(),
    uses = de_scene_use.uses + CASE WHEN de_scene_use.last_used < now() - interval '2 hours' THEN 1 ELSE 0 END`;

/** When the phone says the answer was made: only a sane time (the last 30 days, not in the future), else now. */
function madeAt(at?: string): Date | null {
  const t = at ? Date.parse(at) : NaN;
  return Number.isFinite(t) && t <= Date.now() + 60_000 && t > Date.now() - 30 * 86400_000 ? new Date(t) : null;
}

/** Only this PC, the LAN and Tailscale. index.ts already refuses everything outside localhost and Tailscale; this
 *  repeats the check for the one route that hands out a secret, so loosening the global rule later can't leak the key. */
const privateIp = (ip: string) => {
  const v4 = ip.replace(/^::ffff:/, "");
  if (v4 === "127.0.0.1" || ip === "::1" || /^192\.168\./.test(v4)) return true;
  const m = v4.match(/^100\.(\d+)\./);
  return (!!m && Number(m[1]) >= 64 && Number(m[1]) <= 127) || ip.toLowerCase().startsWith("fd7a:115c:a1e0:");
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

  app.get<{ Querystring: { mode?: string; size?: string } }>("/api/de/next", async (req) => {
    const m = req.query.mode;
    return next(m === "review" || m === "more" || m === "new" ? m : "normal", req.query.size ? Number(req.query.size) : undefined);
  });

  app.get("/api/de/home", async () => home());

  app.post<{ Body: Answer }>("/api/de/answer", async (req, reply) => {
    const a = req.body;
    if (!a?.cardId || !a.roundId || typeof a.correct !== "boolean") return reply.code(400).send({ error: "bad answer" });
    if (!claim(a.clientId)) return { ok: true, duplicate: true };
    const kind = a.kind === "redo" ? (a.mistakeId ? "mistake" : "review") : a.kind;
    try {
      await sql`INSERT INTO de_answers (card_id, round_id, concept, kind, correct, given, answered_at)
        VALUES (${a.cardId}, ${a.roundId}, ${a.concept ?? null}, ${kind}, ${a.correct}, ${a.given ?? null}, ${madeAt(a.at) ?? new Date()})`;
      stored(a.clientId); // the answer itself is in: a retry from here on would count it twice
    } catch (e) {
      release(a.clientId);
      throw e;
    }
    if (a.pool) await sql`UPDATE de_review_pool SET last_used = now(), uses = uses + 1 WHERE id = ${a.cardId}`;
    // a review scene counts as used from its first answer (round-done alone often never arrived, so the same scene came
    // back within hours: his report, 28 Dec); one use per sitting
    if (kind !== "new") topUp(a.concept); // thin concepts get fresh cards in the background (pool.ts)
    const answeredScene = /^scene~(.+)~\d+$/.exec(a.roundId)?.[1];
    if (answeredScene) await sceneUsed(answeredScene);
    if (kind === "mistake" && a.mistakeId) await mistakeReviewed(a.mistakeId, a.correct);
    else if (kind === "review" && a.concept) await schedule("concept:" + a.concept, a.correct);
    // a miss anywhere except on a mistake's own review becomes a new mistake (that one just resets its streak)
    if (!a.correct && kind !== "mistake")
      await mistake({ cardId: a.cardId, concept: a.concept, prompt: a.prompt, given: a.given, correct: a.correctAnswer });
    return { ok: true };
  });

  // already idempotent for the course position (ON CONFLICT); the client id keeps a scene's use count right too
  app.post<{ Body: { roundId: string; kind: string; clientId?: string } }>("/api/de/round-done", async (req) => {
    const { roundId, kind, clientId } = req.body ?? ({} as never);
    if (!claim(clientId)) return { ok: true, duplicate: true };
    try {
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
      if (scene) await sceneUsed(scene);
      await writeReport();
      harvest().catch(() => {}); // looked-up words and questions → review cards (throttled, in the background)
    } catch (e) {
      release(clientId);
      throw e;
    }
    stored(clientId);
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

  app.get("/api/de/ping", async () => ({ ok: true }));
  app.get("/api/de/bundle", async () => bundle());

  // The phone checks typed answers with Claude itself while the PC is off (Martin's choice: the same key as the server).
  // It fetches the key here once, while the PC is reachable, and keeps it in its documents folder; never in git or in
  // the bundle. Answers only LAN/Tailscale/localhost addresses. DE_PHONE_API_KEY (a key of its own, easy to revoke)
  // wins over ANTHROPIC_API_KEY; with neither (the server signed in with `ant auth login`, whose short-lived token is
  // no use to a phone) the phone just can't check directly and lets him mark the answer himself.
  app.get("/api/de/phone-key", async (req, reply) => {
    if (!privateIp(req.ip)) return reply.code(403).send({ error: "forbidden" });
    const key = process.env.DE_PHONE_API_KEY || process.env.ANTHROPIC_API_KEY;
    if (!key) return reply.code(404).send({ error: "no API key in the server's environment" });
    return { key };
  });
  // a direct check from the phone: its cost goes into the same monthly ledger (sent later through the outbox)
  app.post<{ Body: { model: string; usage: { input_tokens: number; output_tokens: number }; clientId?: string } }>("/api/de/phone-usage", async (req, reply) => {
    const b = req.body;
    if (!b?.model || typeof b.usage?.input_tokens !== "number" || typeof b.usage?.output_tokens !== "number")
      return reply.code(400).send({ error: "bad usage" });
    if (!claim(b.clientId)) return { ok: true, duplicate: true };
    try {
      await record("de-check-phone", { input_tokens: b.usage.input_tokens, output_tokens: b.usage.output_tokens } as never, b.model);
    } catch (e) {
      release(b.clientId);
      throw e;
    }
    stored(b.clientId);
    return { ok: true };
  });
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

  app.post<{ Body: { threadId?: number; main?: boolean; cardId?: string; body?: string; chip?: Chip; clientId?: string; context?: string; cards?: boolean } }>("/api/de/frag", async (req, reply) => {
    const b = req.body ?? {};
    const chips = ["anders", "warum", "schwer", "mehr", "laptop", "hae"];
    if (!b.body?.trim() && !(b.chip && chips.includes(b.chip))) return reply.code(400).send({ error: "ask something or pick a chip" });
    try {
      return await ask({ threadId: b.threadId, main: !!b.main, cardId: b.cardId ?? null, body: b.body?.slice(0, 2000), chip: b.chip,
        clientId: b.clientId, context: b.context?.slice(0, 4000), cards: !!b.cards });
    } catch (e) {
      app.log.error(e, "de frag failed");
      if (e instanceof BudgetExceeded) return reply.code(503).send({ error: "The monthly AI budget is used up. Save the question for the laptop instead." });
      return reply.code(503).send({ error: "The tutor couldn't answer right now. Try again in a moment." });
    }
  });
  app.get("/api/de/threads", async () => threads());
  app.get("/api/de/main", async () => mainMessages());

  // Lesen & Hören: topics (topics.ts)
  const topicFail = (reply: { code: (n: number) => { send: (b: unknown) => unknown } }, e: unknown) => {
    app.log.error(e, "de topic failed");
    return reply.code(503).send({ error: e instanceof BudgetExceeded ? "The monthly AI budget is used up." : "The tutor couldn't write that just now. Try again in a moment." });
  };
  app.get("/api/de/topics", async () => listTopics());
  app.get<{ Params: { id: string } }>("/api/de/topics/:id", async (req, reply) => {
    const t = fullTopic(req.params.id);
    if (!t) return reply.code(404).send({ error: "no such topic" });
    topicOpened(t.id);
    return t;
  });
  app.post<{ Body: { request?: string; pick?: boolean } }>("/api/de/topics", async (req, reply) => {
    try {
      const r = req.body?.request?.trim().slice(0, 200);
      return req.body?.pick || !r ? await pickTopic() : await createTopic(r);
    } catch (e) { return topicFail(reply, e); }
  });
  app.post<{ Params: { id: string } }>("/api/de/topics/:id/more", async (req, reply) => {
    try {
      const t = await moreTopic(req.params.id);
      return t ?? reply.code(404).send({ error: "no such topic" });
    } catch (e) { return topicFail(reply, e); }
  });
  app.post<{ Params: { id: string }; Body: { set: number; part: string } }>("/api/de/topics/:id/done", async (req, reply) => {
    const { set, part } = req.body ?? {};
    if (typeof set !== "number" || !PARTS.includes(part as Part) || !fullTopic(req.params.id)) return reply.code(400).send({ error: "bad request" });
    topicDone(req.params.id, set, part as Part);
    return { ok: true };
  });
  app.get<{ Params: { id: string } }>("/api/de/threads/:id", async (req) => thread(Number(req.params.id)));

  app.post<{ Body: { text: string; voice?: string } }>("/api/de/say", async (req, reply) => {
    const t = req.body?.text?.trim();
    if (!t || t.length > 300) return reply.code(400).send({ error: "text missing or too long" });
    try {
      const rel = await say(t, req.body.voice === "M" ? "M" : "F");
      return { url: `/de-media/${rel}`, words: timesFor(rel) };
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
