// Direct messages with a creator. I ask about anything (something from work, a podcast, docs); the creator replies
// in character and tags which concept the question is about, so it counts toward my understanding of that
// concept (understanding.ts) and shapes its next review.
import { LEARNER } from "../learner.ts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { sql } from "../db/index.ts";
import { json } from "../llm.ts";
import { notify } from "../push.ts";
import { threadKey, viewing } from "../presence.ts";
import { requestFromMessage, tagsIn } from "../video/requests.ts";
import { park, parkNote, route } from "../parked.ts";
import { refill } from "../worker.ts";

const SYSTEM = `You play an AI "creator" persona in a personal app that teaches computer science through short videos.
The viewer: ${LEARNER}
They're messaging you directly: a question or a
curiosity that may come from work, a podcast, docs, or one of your videos.

How to reply:
- Stay in your persona's voice, but clarity beats character.
- Answer the actual question in the first sentence, then only what makes it click: an analogy, a tiny example,
  a correction, or the one thing to watch out for. 30-140 words. Plain text, no markdown headings or lists.
- Be precise and honest. If it depends, say on what. If you don't know, say so.
- If the question is mostly outside your field, still give a short useful answer, then suggest the creator who
  covers it (from the list) by name.
- Give the complete answer. Your personality may describe how you run videos or reviews (leaving a step for them
  to fill in, setting puzzles); in a message, keep your voice but drop those habits: never hold back the key step,
  never end on "something's missing" or a riddle. End with at most one short question, and only if it helps.
- Never condescend.`;

const Reply = z.object({ reply: z.string() });

/** `note`: extra instructions, e.g. that the question runs ahead of the curriculum. `conceptId`: what it's about. */
async function replyTo(personaId: string, messageId: number, note: string, conceptId: string | null) {
  const [p] = await sql`SELECT id, name, handle, style, data FROM personas WHERE id = ${personaId}`;
  const history = await sql`SELECT id, author, body FROM messages WHERE persona_id = ${personaId} ORDER BY id DESC LIMIT 20`;
  const others = await sql`SELECT name, data->>'tagline' AS tagline FROM personas WHERE id <> ${personaId} AND style NOT IN ('review', 'bite')`;
  const d = p.data;
  const r = await json({
    purpose: `dm:${personaId}`,
    system: SYSTEM,
    schema: Reply,
    effort: "low",
    maxTokens: 4000,
    messages: [{
      role: "user",
      content: `You are ${p.name} (${p.handle}). ${d.tagline ?? ""}
Personality: ${String(d.personality ?? "").trim()}
Other creators: ${others.map((o) => `${o.name} (${o.tagline})`).join("; ")}

Conversation so far (oldest first):
${history.reverse().map((m) => `${m.author === "me" ? "Viewer" : p.name}: ${m.body}`).join("\n")}

Reply to the viewer's latest message.${note}`,
    }],
  });
  await sql`INSERT INTO messages (persona_id, author, body, concept_id) VALUES (${personaId}, ${personaId}, ${r.reply}, ${conceptId})`;
  await notify({ kind: "dm", title: `${p.name} replied`, body: r.reply.slice(0, 140), personaId });
}

export async function messageRoutes(app: FastifyInstance) {
  // conversations, newest first
  app.get("/api/messages", async () =>
    sql`SELECT DISTINCT ON (m.persona_id) m.persona_id, m.author, m.body, m.created_at, p.name, p.handle, p.data->'visuals'->>'color' AS color,
          (SELECT count(*)::int FROM messages u WHERE u.persona_id = m.persona_id AND u.author <> 'me' AND u.read_at IS NULL) AS unread
        FROM messages m JOIN personas p ON p.id = m.persona_id ORDER BY m.persona_id, m.id DESC`
      .then((rows) => rows.sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at))));

  app.get<{ Params: { persona: string } }>("/api/messages/:persona", async (req) => {
    const rows = await sql`
      SELECT m.id, m.author, m.body, m.created_at, c.title AS concept,
        CASE WHEN av.id IS NULL THEN NULL ELSE json_build_object('id', av.id, 'title', av.title, 'duration_s', av.duration_s,
          'thumb', '/media/videos/' || av.id || '/thumb.jpg') END AS answer_video
      FROM messages m LEFT JOIN concepts c ON c.id = m.concept_id LEFT JOIN videos av ON av.id = m.answer_video_id AND av.status = 'ready'
      WHERE m.persona_id = ${req.params.persona} ORDER BY m.id`;
    viewing(threadKey.chat(req.params.persona));
    await sql`UPDATE messages SET read_at = now() WHERE persona_id = ${req.params.persona} AND author <> 'me' AND read_at IS NULL`;
    await sql`UPDATE notifications SET read_at = now() WHERE persona_id = ${req.params.persona} AND read_at IS NULL`;
    return rows;
  });

  app.post<{ Params: { persona: string }; Body: { body: string; clientId?: string } }>("/api/messages/:persona", async (req, reply) => {
    const body = (req.body?.body ?? "").trim();
    if (!body) return reply.code(400).send({ error: "empty" });
    const [persona] = await sql`SELECT 1 FROM personas WHERE id = ${req.params.persona}`;
    if (!persona) return reply.code(404).send({ error: "no such creator" });
    const [m] = await sql`
      INSERT INTO messages (persona_id, author, body, client_id) VALUES (${req.params.persona}, 'me', ${body}, ${req.body.clientId ?? null})
      ON CONFLICT (client_id) DO UPDATE SET body = EXCLUDED.body
      RETURNING id, author, body, created_at, (xmax = 0) AS inserted`;
    if (m.inserted) {
      const persona = req.params.persona;
      (async () => {
        // "#video" asks for the answer as a video, made by a reviewer and sent in this chat
        if (await requestFromMessage(persona, m.id, (x) => app.log.info(x))) return;
        // tag the question's concept; one I haven't reached yet gets a short answer and is saved for its video
        const t = await tagsIn(body);
        const recent = await sql`SELECT author, body FROM messages WHERE persona_id = ${persona} AND id < ${m.id} ORDER BY id DESC LIMIT 6`;
        const context = recent.length ? `Earlier in this chat (newest first):\n${recent.map((x) => `${x.author === "me" ? "Viewer" : x.author}: ${x.body}`).join("\n")}` : "";
        const r = await route(t.clean || body, null, t, context);
        if (r.conceptId) await sql`UPDATE messages SET concept_id = ${r.conceptId} WHERE id = ${m.id}`;
        await park(r, t.clean || body, { messageId: m.id, personaId: persona });
        await replyTo(persona, m.id, parkNote(r), r.conceptId);
        if (r.pulled) refill("pulled by #now").catch((e) => app.log.error(e, "refill failed"));
      })().catch((e) => app.log.error(e, "dm reply failed"));
    }
    return m;
  });
}
