import type { FastifyInstance } from "fastify";
import { sql } from "../db/index.ts";
import { evaluate, finalLevels, loadGraph, MAX_QUESTIONS, nextQuestion, shuffled } from "../quiz/engine.ts";
import { text } from "../llm.ts";

type Ans = { question_id: number; correct: boolean; confidence: string };
const answersOf = (sessionId: number) =>
  sql<Ans[]>`SELECT question_id, correct, confidence FROM quiz_answers WHERE session_id = ${sessionId} ORDER BY id`;

export async function placementRoutes(app: FastifyInstance) {
  let graph = await loadGraph(sql);

  app.get("/api/placement", async () => {
    const [s] = await sql`SELECT id, started_at, finished_at FROM quiz_sessions WHERE kind = 'placement' ORDER BY id DESC LIMIT 1`;
    if (!s) return { session: null, bankSize: graph.questions.length, max: MAX_QUESTIONS };
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM quiz_answers WHERE session_id = ${s.id}`;
    return { session: { ...s, answered: n }, bankSize: graph.questions.length, max: MAX_QUESTIONS };
  });

  app.post("/api/placement/start", async () => {
    graph = await loadGraph(sql); // pick up re-seeded questions
    const [open] = await sql`SELECT id FROM quiz_sessions WHERE kind = 'placement' AND finished_at IS NULL ORDER BY id DESC LIMIT 1`;
    if (open) return { id: open.id };
    const [s] = await sql`INSERT INTO quiz_sessions (kind) VALUES ('placement') RETURNING id`;
    return { id: s.id };
  });

  app.get<{ Params: { id: string } }>("/api/placement/:id/next", async (req) => {
    const id = Number(req.params.id);
    const answers = await answersOf(id);
    const next = nextQuestion(graph, answers);
    if (!next) return { done: true, answered: answers.length };
    const q = next.question;
    const c = graph.concepts.get(q.concept_id)!;
    const track = graph.tracks.find((t) => t.id === c.track_id)!;
    return {
      done: false,
      answered: answers.length,
      remainingEstimate: next.remainingEstimate,
      question: {
        id: q.id,
        text: q.question,
        concept: c.title,
        track: track.name,
        optional: track.optional,
        choices: shuffled(q.choices, id * 7919 + q.id),
      },
    };
  });

  app.post<{ Params: { id: string }; Body: { questionId: number; chosen: number; confidence: string; ms?: number } }>(
    "/api/placement/:id/answer",
    async (req, reply) => {
      const id = Number(req.params.id);
      const { questionId, chosen, confidence, ms } = req.body;
      if (!["sure", "think", "guess"].includes(confidence)) return reply.code(400).send({ error: "bad confidence" });
      const q = graph.questions.find((x) => x.id === questionId);
      if (!q) return reply.code(404).send({ error: "no such question" });
      const dup = await sql`SELECT 1 FROM quiz_answers WHERE session_id = ${id} AND question_id = ${questionId}`;
      const correct = chosen === q.answer;
      if (!dup.length)
        await sql`INSERT INTO quiz_answers (session_id, question_id, chosen, correct, confidence, ms)
          VALUES (${id}, ${questionId}, ${chosen}, ${correct}, ${confidence}, ${ms ?? null})`;
      return { correct, answer: q.answer, why: q.why };
    },
  );

  app.post<{ Params: { id: string } }>("/api/placement/:id/finish", async (req) => {
    const id = Number(req.params.id);
    const levels = finalLevels(graph, await answersOf(id));
    await sql.begin(async (tx) => {
      for (const [concept, level] of levels) {
        const source = level.startsWith("likely") || level === "untested" ? "inferred" : "placement";
        await tx`INSERT INTO mastery (concept_id, level, source) VALUES (${concept}, ${level}, ${source})
          ON CONFLICT (concept_id) DO UPDATE SET level = EXCLUDED.level, source = EXCLUDED.source, updated_at = now()`;
      }
      await tx`UPDATE quiz_sessions SET finished_at = coalesce(finished_at, now()) WHERE id = ${id}`;
    });
    return { ok: true };
  });

  app.get<{ Params: { id: string } }>("/api/placement/:id/results", async (req) => {
    const id = Number(req.params.id);
    const answers = await answersOf(id);
    const levels = finalLevels(graph, answers);
    const tracks = graph.tracks.map((t) => {
      const cs = [...graph.concepts.values()].filter((c) => c.track_id === t.id).sort((a, b) => a.depth - b.depth);
      const counts: Record<string, number> = {};
      for (const c of cs) counts[levels.get(c.id)!] = (counts[levels.get(c.id)!] ?? 0) + 1;
      return {
        id: t.id,
        name: t.name,
        optional: t.optional,
        counts,
        concepts: cs.map((c) => ({ id: c.id, title: c.title, depth: c.depth, level: levels.get(c.id) })),
      };
    });
    const sure = answers.filter((a) => a.confidence === "sure");
    const calibration = {
      answered: answers.length,
      correct: answers.filter((a) => a.correct).length,
      sureAnswers: sure.length,
      sureCorrect: sure.filter((a) => a.correct).length,
      unsureCorrect: answers.filter((a) => a.confidence !== "sure" && a.correct).length,
      unsureTotal: answers.filter((a) => a.confidence !== "sure").length,
    };
    return { tracks, calibration };
  });

  // Post-quiz chat: probes the shaky areas. An empty message asks Claude to open the conversation.
  app.get<{ Params: { id: string } }>("/api/placement/:id/chat", async (req) => {
    return sql`SELECT role, content, created_at FROM chat_messages WHERE session_id = ${Number(req.params.id)} ORDER BY id`;
  });

  app.post<{ Params: { id: string }; Body: { message?: string } }>("/api/placement/:id/chat", async (req) => {
    const id = Number(req.params.id);
    const msg = (req.body?.message ?? "").trim();
    if (!msg) {
      // re-opening an existing chat: don't call Claude again, just return the last reply
      const [last] = await sql`SELECT content FROM chat_messages WHERE session_id = ${id} AND role = 'assistant' ORDER BY id DESC LIMIT 1`;
      if (last) return { reply: last.content };
    } else await sql`INSERT INTO chat_messages (session_id, role, content) VALUES (${id}, 'user', ${msg})`;
    const history = await sql<{ role: "user" | "assistant"; content: string }[]>`
      SELECT role, content FROM chat_messages WHERE session_id = ${id} ORDER BY id`;
    const answers = await sql`
      SELECT c.title, t.name AS track, q.question, q.choices->>q.answer AS right_answer,
             q.choices->>a.chosen AS my_answer, a.correct, a.confidence
      FROM quiz_answers a JOIN quiz_questions q ON q.id = a.question_id
      JOIN concepts c ON c.id = q.concept_id JOIN tracks t ON t.id = c.track_id
      WHERE a.session_id = ${id} ORDER BY a.id`;
    const levels = evaluate(graph, await answersOf(id));
    const shaky = [...levels].filter(([, l]) => l === "shaky").map(([c]) => graph.concepts.get(c)!.title);
    const missed = [...levels].filter(([, l]) => l === "unknown").map(([c]) => graph.concepts.get(c)!.title);

    const system = `You are the study-room tutor in a personal app that teaches computer science through short videos.
The learner is a working full-stack software engineer.

They just finished an adaptive placement quiz. Your job in this chat:
- Probe the areas where they were unsure or wrong, one short question at a time, to tell a real gap from a slip or nerves.
- When they explain something, tell them plainly whether it's right, and fill the gap in two or three sentences.
- Be warm and direct, never lecture. Short messages: this is a chat, not an essay. No headings.
- Point out things they know better than they think (correct answers they marked as unsure).
- After about 8-12 exchanges, or when they ask, wrap up with a short list of the 3-5 areas that matter most to start the videos with.`;
    const context = `Quiz answers (question | their answer | correct answer | right? | confidence):
${answers.map((a) => `- [${a.track}] ${a.question} | ${a.my_answer} | ${a.right_answer} | ${a.correct ? "right" : "wrong"} | ${a.confidence}`).join("\n")}

Concepts rated shaky: ${shaky.join(", ") || "none"}
Concepts missed: ${missed.join(", ") || "none"}`;

    const messages = [
      { role: "user" as const, content: context + (history.length ? "" : "\n\nStart the conversation.") },
      ...(history.length ? [{ role: "assistant" as const, content: "Got it, I have their results." }] : []),
      ...history.map((h) => ({ role: h.role, content: h.content })),
    ];
    const reply = await text({ purpose: "placement-chat", system, messages, effort: "medium", maxTokens: 4000 });
    await sql`INSERT INTO chat_messages (session_id, role, content) VALUES (${id}, 'assistant', ${reply})`;
    return { reply };
  });
}
