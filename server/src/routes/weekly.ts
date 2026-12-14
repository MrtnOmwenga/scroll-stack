// Weekly session at the PC: a short test on what the week's videos covered, then a chat.
// Questions come from the bank first; concepts with no fresh question get new ones written by Claude.
import { LEARNER } from "../learner.ts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { sql } from "../db/index.ts";
import { json } from "../llm.ts";
import { review } from "../srs.ts";
import { shuffled } from "../quiz/engine.ts";
import { chatHistory, chatTurn } from "../chat.ts";

const MAX_CONCEPTS = 12;

type State = { questions: number[]; week: WeekStats };
type WeekStats = Awaited<ReturnType<typeof weekStats>>;

async function weekStats() {
  const [w] = await sql`
    SELECT count(DISTINCT video_id)::int AS watched,
           count(DISTINCT video_id) FILTER (WHERE completed)::int AS completed,
           count(DISTINCT at::date)::int AS days,
           coalesce(round(sum(watched_ms) / 60000.0), 0)::int AS minutes
    FROM watch_events WHERE at > now() - interval '7 days'`;
  const [r] = await sql`
    SELECT count(*) FILTER (WHERE liked)::int AS liked, count(*) FILTER (WHERE saved)::int AS saved
    FROM reactions WHERE updated_at > now() - interval '7 days'`;
  const [q] = await sql`
    SELECT count(*)::int AS answered, count(*) FILTER (WHERE correct)::int AS correct
    FROM feed_answers WHERE answered_at > now() - interval '7 days'`;
  const [c] = await sql`SELECT count(*)::int AS n FROM comments WHERE author = 'me' AND created_at > now() - interval '7 days'`;
  return { ...w, ...r, feedQuiz: q, comments: c.n } as {
    watched: number; completed: number; days: number; minutes: number; liked: number; saved: number;
    feedQuiz: { answered: number; correct: number }; comments: number;
  };
}

/** Concepts worth testing this week, most important first. */
async function pickConcepts() {
  const rows = await sql<{ concept_id: string; score: number }[]>`
    WITH s AS (
      SELECT v.concept_id, 1 AS w FROM watch_events e JOIN videos v ON v.id = e.video_id
        WHERE e.at > now() - interval '7 days'
      UNION ALL SELECT v.concept_id, 2 FROM reactions r JOIN videos v ON v.id = r.video_id
        WHERE r.saved AND r.updated_at > now() - interval '7 days'
      UNION ALL SELECT q.concept_id, 3 FROM feed_answers f JOIN quiz_questions q ON q.id = f.question_id
        WHERE NOT f.correct AND f.answered_at > now() - interval '7 days'
      UNION ALL SELECT concept_id, 1 FROM review_schedule WHERE due_at < now() + interval '1 day'
    )
    SELECT concept_id, sum(w)::int AS score FROM s GROUP BY concept_id ORDER BY score DESC, concept_id LIMIT ${MAX_CONCEPTS}`;
  let ids = rows.map((r) => r.concept_id);
  if (ids.length < 6) {
    // a quiet week: top up with shaky concepts from the map
    const extra = await sql<{ concept_id: string }[]>`
      SELECT concept_id FROM mastery WHERE level = 'shaky' AND concept_id <> ALL(${ids}::text[])
      ORDER BY updated_at DESC LIMIT ${MAX_CONCEPTS - ids.length}`;
    ids = ids.concat(extra.map((e) => e.concept_id));
  }
  return ids;
}

const NewQuestions = z.object({
  questions: z.array(
    z.object({
      concept_id: z.string(),
      question: z.string(),
      choices: z.array(z.string()),
      answer: z.number().int(),
      why: z.string(),
    }),
  ),
});

async function buildTest(conceptIds: string[]) {
  const picked: number[] = [];
  const missing: string[] = [];
  for (const cid of conceptIds) {
    // a question not seen in the last two weeks, preferring ones never asked
    const [q] = await sql`
      SELECT q.id FROM quiz_questions q
      WHERE q.concept_id = ${cid}
        AND NOT EXISTS (SELECT 1 FROM quiz_answers a WHERE a.question_id = q.id AND a.answered_at > now() - interval '14 days')
        AND NOT EXISTS (SELECT 1 FROM feed_answers f WHERE f.question_id = q.id AND f.answered_at > now() - interval '14 days')
      ORDER BY (SELECT count(*) FROM quiz_answers a WHERE a.question_id = q.id), random() LIMIT 1`;
    if (q) picked.push(q.id);
    else missing.push(cid);
  }
  if (missing.length) {
    const concepts = await sql`
      SELECT c.id, c.title, t.name AS track,
        (SELECT string_agg(p.title, ', ') FROM concept_edges e JOIN concepts p ON p.id = e.prereq_id WHERE e.concept_id = c.id) AS prereqs
      FROM concepts c JOIN tracks t ON t.id = c.track_id WHERE c.id = ANY(${missing}::text[])`;
    const out = await json({
      purpose: "weekly-questions",
      effort: "low",
      maxTokens: 8000,
      schema: NewQuestions,
      system: `You write multiple-choice questions for a working software engineer reviewing computer science concepts.
One question per concept. Test understanding, not trivia: a scenario, a "what happens if", or a "why". Exactly 4 choices, plausible distractors, one clearly right answer.
"answer" is the 0-based index of the right choice. "why" is one or two sentences explaining it.`,
      messages: [{ role: "user", content: concepts.map((c) => `- ${c.id}: ${c.title} (${c.track}${c.prereqs ? `; builds on ${c.prereqs}` : ""})`).join("\n") }],
    });
    for (const q of out.questions) {
      if (!missing.includes(q.concept_id) || q.choices.length !== 4 || q.answer < 0 || q.answer > 3) continue;
      const [row] = await sql`
        INSERT INTO quiz_questions (concept_id, question, choices, answer, why, source)
        VALUES (${q.concept_id}, ${q.question}, ${sql.json(q.choices)}, ${q.answer}, ${q.why}, 'weekly')
        ON CONFLICT (concept_id, question) DO UPDATE SET why = EXCLUDED.why RETURNING id`;
      picked.push(row.id);
    }
  }
  return picked;
}

const stateOf = async (id: number) => {
  const [s] = await sql`SELECT state, finished_at FROM quiz_sessions WHERE id = ${id} AND kind = 'weekly'`;
  return s as { state: State; finished_at: Date | null } | undefined;
};

const answersOf = (id: number) => sql<{ question_id: number; correct: boolean; confidence: string }[]>`
  SELECT question_id, correct, confidence FROM quiz_answers WHERE session_id = ${id} ORDER BY id`;

export async function weeklyRoutes(app: FastifyInstance) {
  app.get("/api/weekly", async () => {
    const [p] = await sql`SELECT 1 FROM quiz_sessions WHERE kind = 'placement' AND finished_at IS NOT NULL LIMIT 1`;
    const [s] = await sql`SELECT id, started_at, finished_at, state FROM quiz_sessions WHERE kind = 'weekly' ORDER BY id DESC LIMIT 1`;
    const week = await weekStats();
    let session = null;
    if (s) {
      const [{ n }] = await sql`SELECT count(*)::int AS n FROM quiz_answers WHERE session_id = ${s.id}`;
      session = { id: s.id, started_at: s.started_at, finished_at: s.finished_at, answered: n, total: s.state.questions?.length ?? 0 };
    }
    const due = !s || (!!s.finished_at && Date.now() - new Date(s.finished_at).getTime() > 5 * 86400e3);
    return { placementDone: !!p, session, due, week };
  });

  app.post("/api/weekly/start", async (_req, reply) => {
    const [open] = await sql`SELECT id FROM quiz_sessions WHERE kind = 'weekly' AND finished_at IS NULL ORDER BY id DESC LIMIT 1`;
    if (open) return { id: open.id };
    const concepts = await pickConcepts();
    if (!concepts.length) return reply.code(409).send({ error: "Nothing to review yet: watch some videos first." });
    const questions = await buildTest(concepts);
    const state: State = { questions, week: await weekStats() };
    const [s] = await sql`INSERT INTO quiz_sessions (kind, state) VALUES ('weekly', ${sql.json(state)}) RETURNING id`;
    return { id: s.id };
  });

  app.get<{ Params: { id: string } }>("/api/weekly/:id/next", async (req, reply) => {
    const id = Number(req.params.id);
    const s = await stateOf(id);
    if (!s) return reply.code(404).send({ error: "no such session" });
    const answered = new Set((await answersOf(id)).map((a) => a.question_id));
    const qid = s.state.questions.find((q) => !answered.has(q));
    if (!qid) return { done: true, answered: answered.size };
    const [q] = await sql`
      SELECT q.id, q.question, q.choices, c.title AS concept, t.name AS track, t.optional
      FROM quiz_questions q JOIN concepts c ON c.id = q.concept_id JOIN tracks t ON t.id = c.track_id WHERE q.id = ${qid}`;
    return {
      done: false,
      answered: answered.size,
      remainingEstimate: s.state.questions.length - answered.size,
      question: { id: q.id, text: q.question, concept: q.concept, track: q.track, optional: q.optional, choices: shuffled(q.choices, id * 7919 + q.id) },
    };
  });

  app.post<{ Params: { id: string }; Body: { questionId: number; chosen: number; confidence: string; ms?: number } }>(
    "/api/weekly/:id/answer",
    async (req, reply) => {
      const id = Number(req.params.id);
      const { questionId, chosen, confidence, ms } = req.body;
      if (!["sure", "think", "guess", "dontknow"].includes(confidence)) return reply.code(400).send({ error: "bad confidence" });
      const [q] = await sql`SELECT concept_id, answer, why FROM quiz_questions WHERE id = ${questionId}`;
      if (!q) return reply.code(404).send({ error: "no such question" });
      const correct = chosen === q.answer;
      const [dup] = await sql`SELECT 1 FROM quiz_answers WHERE session_id = ${id} AND question_id = ${questionId}`;
      if (!dup) {
        await sql`INSERT INTO quiz_answers (session_id, question_id, chosen, correct, confidence, ms)
          VALUES (${id}, ${questionId}, ${chosen}, ${correct}, ${confidence}, ${ms ?? null})`;
        // a lucky guess counts as shaky: back in a couple of days, not a lapse
        await review(q.concept_id, !correct ? "quiz_wrong" : confidence === "guess" ? "saved" : "quiz_right");
      }
      return { correct, answer: q.answer, why: q.why };
    },
  );

  app.post<{ Params: { id: string } }>("/api/weekly/:id/finish", async (req) => {
    await sql`UPDATE quiz_sessions SET finished_at = coalesce(finished_at, now()) WHERE id = ${Number(req.params.id)} AND kind = 'weekly'`;
    return { ok: true };
  });

  const detail = (id: number) => sql`
    SELECT c.id AS concept_id, c.title, t.name AS track, q.question, q.choices->>q.answer AS right_answer,
           coalesce(q.choices->>a.chosen, '(said they didn''t know)') AS my_answer, a.correct, a.confidence
    FROM quiz_answers a JOIN quiz_questions q ON q.id = a.question_id
    JOIN concepts c ON c.id = q.concept_id JOIN tracks t ON t.id = c.track_id
    WHERE a.session_id = ${id} ORDER BY a.id`;

  app.get<{ Params: { id: string } }>("/api/weekly/:id/results", async (req, reply) => {
    const id = Number(req.params.id);
    const s = await stateOf(id);
    if (!s) return reply.code(404).send({ error: "no such session" });
    const rows = await detail(id);
    const sure = rows.filter((a) => a.confidence === "sure");
    const unsure = rows.filter((a) => !["sure", "dontknow"].includes(a.confidence));
    return {
      week: s.state.week,
      calibration: {
        answered: rows.length,
        correct: rows.filter((a) => a.correct).length,
        sureAnswers: sure.length,
        sureCorrect: sure.filter((a) => a.correct).length,
        unsureCorrect: unsure.filter((a) => a.correct).length,
        unsureTotal: unsure.length,
      },
      concepts: rows.map((r) => ({
        title: r.title,
        track: r.track,
        level: !r.correct ? "unknown" : r.confidence === "guess" ? "shaky" : "known",
      })),
    };
  });

  app.get<{ Params: { id: string } }>("/api/weekly/:id/chat", async (req) => chatHistory(Number(req.params.id)));

  app.post<{ Params: { id: string }; Body: { message?: string } }>("/api/weekly/:id/chat", async (req, reply) => {
    const id = Number(req.params.id);
    const s = await stateOf(id);
    if (!s) return reply.code(404).send({ error: "no such session" });
    const rows = await detail(id);
    const w = s.state.week;
    const watchedTitles = await sql`
      SELECT DISTINCT v.title FROM watch_events e JOIN videos v ON v.id = e.video_id WHERE e.at > now() - interval '7 days' LIMIT 60`;
    const system = `You are the study-room tutor in a personal app that teaches computer science through short videos.
The learner: ${LEARNER}

This is their weekly session: they just took a short test on what this week's videos covered. In this chat:
- Open with one or two lines on how the week went (use the numbers; be encouraging but honest, never gushing).
- Then work through what they got wrong or guessed, one short question at a time. Ask them to explain in their own words; tell them plainly if it's right and fill the gap in two or three sentences.
- Connect ideas across topics where it helps ("this is the same trade-off as…").
- Short messages, no headings. This is a chat, not a lecture.
- After about 6-10 exchanges, or when they ask, close with 2-4 things to focus on next week.`;
    const context = `This week: ${w.watched} videos watched (${w.completed} to the end) over ${w.days} days, about ${w.minutes} minutes. Liked ${w.liked}, saved ${w.saved}. Feed quiz cards: ${w.feedQuiz.correct}/${w.feedQuiz.answered}. Comments: ${w.comments}.
Videos watched: ${watchedTitles.map((t) => t.title).join("; ") || "none"}

Test answers (question | their answer | correct answer | right? | confidence):
${rows.map((a) => `- [${a.track}] ${a.question} | ${a.my_answer} | ${a.right_answer} | ${a.correct ? "right" : "wrong"} | ${a.confidence}`).join("\n") || "(no answers)"}`;
    return chatTurn({ sessionId: id, message: req.body?.message, system, context, purpose: "weekly-chat" });
  });
}
