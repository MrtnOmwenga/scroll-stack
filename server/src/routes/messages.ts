// Direct messages with a creator. I ask about anything (something from work, a podcast, docs); the creator replies
// in character and tags which concept the question is about, so it counts toward my understanding of that
// concept (understanding.ts) and shapes its next review.
import { LEARNER } from "../learner.ts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { sql } from "../db/index.ts";
import { HAIKU, json } from "../llm.ts";
import { notify } from "../push.ts";
import { threadKey, viewing } from "../presence.ts";
import { requestFromMessage, tagsIn } from "../video/requests.ts";
import { park, parkNote, questionText, route } from "../parked.ts";
import { WINDOW, recentTurns, topicMemory, turnsText } from "../memory.ts";
import { saveImage, withImage } from "../images.ts";
import { DrawField, MEDIA_RULE, draw } from "../video/draw.ts";
import { refill } from "../worker.ts";

const SYSTEM = `You play an AI "creator" persona in a personal app that teaches computer science through short videos.
The viewer: ${LEARNER}
They're messaging you directly: a question or a
curiosity that may come from work, a podcast, docs, or one of your videos.

How to reply:
- Stay in your persona's voice, but clarity beats character.
- Answer the actual question in the first sentence, then only what makes it click: an analogy, a tiny example,
  a correction, or the one thing to watch out for. Fit the length to the question: 30-80 words for a quick one, up
  to about 250 when it needs it, e.g. how to set something up. Cover everything they asked. Plain text, no markdown
  headings; short numbered steps are fine for a how-to.
- Don't open the way your recent replies in this chat did (e.g. "Hypothetical:" every time). Vary it.
- Be precise and honest. If it depends, say on what. If you don't know, say so.
- If the question is mostly outside your field, still give a short useful answer, then suggest the creator who
  covers it (from the list) by name.
- Give the complete answer. Your personality may describe how you run videos or reviews (leaving a step for them
  to fill in, setting puzzles); in a message, keep your voice but drop those habits: never hold back the key step,
  never end on "something's missing" or a riddle. End with at most one short question, and only if it helps.
${MEDIA_RULE}
- Never condescend.`;

const imageNote = z.string().nullable().default(null)
  .describe("Only if the viewer's latest message has an image: one plain line saying what it shows (e.g. 'a Python traceback ending in KeyError: user_id'), kept so later replies know. Otherwise null");
const Reply = z.object({ reply: z.string(), image_note: imageNote, draw: DrawField });
const RoomReply = z.object({
  reply: z.string(),
  image_note: imageNote,
  draw: DrawField,
  guest: z.string().nullable().describe("Id of ONE other creator whose field adds a genuinely different, useful angle, or null (the usual case)"),
  guest_angle: z.string().nullable().describe("One sentence: the angle they'd add, or null"),
});

const ROOM = `You're answering in "Ask anyone", a group chat with every creator in the app. The viewer asks general
questions there when they don't know who to ask, and whoever fits best answers. You were picked for this one.
Other creators may have answered earlier messages in the room; build on what they said rather than repeating it.`;

/** Recent room messages, oldest first, with who wrote each. */
async function roomHistory(before: number, n: number) {
  const rows = await sql`SELECT m.author, m.body, p.name FROM messages m LEFT JOIN personas p ON p.id = m.author
    WHERE m.room AND m.id <= ${before} ORDER BY m.id DESC LIMIT ${n}`;
  return rows.reverse().map((m) => `${m.author === "me" ? "Viewer" : m.name}: ${m.body}`).join("\n");
}

/**
 * A creator answers my message. `note`: extra instructions, e.g. that the question runs ahead of the curriculum.
 * `conceptId`: what it's about. `room`: the message is in "Ask anyone", where another creator may add an angle.
 */
async function replyTo(personaId: string, messageId: number, note: string, conceptId: string | null, room = false, forceDraw = false) {
  const [p] = await sql`SELECT id, name, handle, style, data FROM personas WHERE id = ${personaId}`;
  const others = await sql`SELECT id, name, data->>'tagline' AS tagline FROM personas WHERE id <> ${personaId} AND style NOT IN ('review', 'bite')`;
  const d = p.data;
  // the last few turns here, plus what the app knows about the question's topic from anywhere (memory.ts)
  const turns = await recentTurns({ messageId });
  const [{ image, body: question }] = await sql`SELECT image, body FROM messages WHERE id = ${messageId}`;
  const conversation = turnsText(turns) + (await topicMemory(conceptId, { messageIds: turns.map((t) => t.id) }));
  const r = await json({
    purpose: room ? `room:${personaId}` : `dm:${personaId}`,
    system: room ? `${SYSTEM}\n\n${ROOM}` : SYSTEM,
    schema: room ? RoomReply : Reply,
    effort: "low",
    maxTokens: 4000,
    messages: [{
      role: "user",
      content: withImage(`You are ${p.name} (${p.handle}). ${d.tagline ?? ""}
Personality: ${String(d.personality ?? "").trim()}
Other creators: ${others.map((o) => `${room ? `${o.id}: ` : ""}${o.name} (${o.tagline})`).join("; ")}

Conversation so far (oldest first):
${conversation}
${image ? "\nThe image above is attached to the viewer's latest message. Answer about what it actually shows; if part of it is unreadable, say which part.\n" : ""}
Reply to the viewer's latest message.${note}${room && !note ? "\nThen decide whether ONE other creator should add a second angle. Usually not: only when the question genuinely spans their field too." : ""}`, image),
    }],
  });
  if (image && r.image_note) await sql`UPDATE messages SET image_note = ${r.image_note} WHERE id = ${messageId}`;
  const [mine] = await sql`INSERT INTO messages (persona_id, author, body, concept_id, room) VALUES (${personaId}, ${personaId}, ${r.reply}, ${conceptId}, ${room}) RETURNING id`;
  // a picture follows the text when the creator chose one, or I asked with #draw
  const what = r.draw ?? (forceDraw ? "Whatever best shows the answer to the viewer's question" : null);
  if (what) {
    draw({ key: `m${mine.id}`, question, reply: r.reply, what, image, persona: { id: p.id, name: p.name, handle: p.handle, color: d.visuals.color } })
      .then((x) => x && sql`UPDATE messages SET image = ${x.path}, image_note = ${x.caption} WHERE id = ${mine.id}`)
      .catch((e) => console.warn(`drawing for message ${mine.id} failed: ${e}`));
  }
  await notify(room ? { kind: "room", title: `${p.name} answered in Ask anyone`, body: r.reply.slice(0, 140), room: true }
    : { kind: "dm", title: `${p.name} replied`, body: r.reply.slice(0, 140), personaId });

  const g = room && !note && "guest" in r && r.guest && r.guest !== personaId ? others.find((o) => o.id === r.guest) : null;
  if (!g) return;
  const [gp] = await sql`SELECT id, name, handle, data FROM personas WHERE id = ${g.id}`;
  const second = await json({
    purpose: `room:${gp.id}:guest`,
    system: `${SYSTEM}\n\n${ROOM}`,
    schema: Reply,
    effort: "low",
    maxTokens: 3000,
    messages: [{
      role: "user",
      content: `You are ${gp.name} (${gp.handle}). ${gp.data.tagline ?? ""}
Personality: ${String(gp.data.personality ?? "").trim()}
${p.name} already answered. Add a second angle from your field: ${"guest_angle" in r ? r.guest_angle : ""}
Don't repeat ${p.name}; keep it short (20-80 words).

Conversation so far (oldest first):
${conversation}${image && r.image_note ? `\n(The viewer's image shows: ${r.image_note})` : ""}
${p.name}: ${r.reply}`,
    }],
  });
  await sql`INSERT INTO messages (persona_id, author, body, concept_id, room) VALUES (${gp.id}, ${gp.id}, ${second.reply}, ${conceptId}, true)`;
  await notify({ kind: "room", title: `${gp.name} added another angle`, body: second.reply.slice(0, 140), room: true });
}

const Pick = z.object({ persona: z.string().describe("Id of the creator who should answer") });

/**
 * Who answers a room question: the creator I @named; else the creator who teaches the question's concept;
 * else Haiku picks by field, preferring whoever answered last when it's a follow-up.
 */
async function roomResponder(question: string, mention: string | null, conceptId: string | null, messageId: number) {
  if (mention) return mention;
  if (conceptId) {
    const [c] = await sql`SELECT c.persona_id FROM concepts c JOIN personas p ON p.id = c.persona_id WHERE c.id = ${conceptId} AND p.style NOT IN ('review', 'bite')`;
    if (c) return c.persona_id as string;
  }
  const creators = await sql`SELECT id, name, data->>'tagline' AS tagline FROM personas WHERE style NOT IN ('review', 'bite') ORDER BY id`;
  const [last] = await sql`SELECT author FROM messages WHERE room AND author <> 'me' AND id < ${messageId} ORDER BY id DESC LIMIT 1`;
  const r = await json({
    purpose: "room:pick",
    model: HAIKU,
    system: "You pick which creator in a learning app should answer a viewer's question, by their field.",
    schema: Pick,
    effort: "low",
    maxTokens: 1000,
    messages: [{
      role: "user",
      content: `Creators (id: name, field):
${creators.map((c) => `${c.id}: ${c.name}, ${c.tagline}`).join("\n")}

Recent conversation (oldest first):
${await roomHistory(messageId - 1, WINDOW) || "(none)"}

Question: "${question}"
${last ? `If it's a follow-up to the last answer, pick ${last.author}, who gave it.` : ""}`,
    }],
  });
  return creators.some((c) => c.id === r.persona) ? r.persona : (last?.author ?? creators[0].id);
}

/**
 * Answer a message of mine (direct message or Ask anyone): route it, then reply, make a video, or park it.
 * Runs after the message is stored, and again at startup for any a restart cut off (resume.ts).
 */
export async function answerMessage(messageId: number, log: (m: string) => void) {
  const [m] = await sql`SELECT id, body, room, persona_id, image FROM messages WHERE id = ${messageId}`;
  const { body, room } = m;
  const target = { id: m.persona_id as string };
  const image: string | null = m.image;
  const t = await tagsIn(body);
  const q = image && !t.clean ? "(an image, no text: what does it show, and what's going on?)"
    : (await questionText(t.clean, { messageId: m.id, room, personaId: target.id })) || body;
  let persona: string = target.id;
  let context: string;
  let routed: Awaited<ReturnType<typeof route>> | null = null;
  if (room) {
    // pick who answers from the question's concept; they get the message (and any #video request)
    const before = await roomHistory(m.id - 1, WINDOW);
    context = before ? `Earlier in this chat (oldest first):\n${before}` : "";
    routed = await route(q, null, t, context, image);
    persona = await roomResponder(q, t.mention, routed.conceptId, m.id);
    await sql`UPDATE messages SET persona_id = ${persona} WHERE id = ${m.id}`;
  } else {
    const recent = await sql`SELECT author, body FROM messages WHERE persona_id = ${persona} AND NOT room AND id < ${m.id} ORDER BY id DESC LIMIT 6`;
    context = recent.length ? `Earlier in this chat (newest first):\n${recent.map((x) => `${x.author === "me" ? "Viewer" : x.author}: ${x.body}`).join("\n")}` : "";
  }
  // "#video" asks for the answer as a video, made by a reviewer and sent in this chat
  if (await requestFromMessage(persona, m.id, log)) return;
  // tag the question's concept; one I haven't reached yet gets a short answer and is saved for its video
  const r = routed ?? (await route(q, null, t, context, image));
  if (r.conceptId) await sql`UPDATE messages SET concept_id = ${r.conceptId} WHERE id = ${m.id}`;
  const first = await park(r, q, { messageId: m.id, personaId: persona });
  await replyTo(persona, m.id, parkNote(r, first), r.conceptId, room, t.draw);
  if (r.pulled) refill("pulled by #now").catch((e) => log(`refill failed: ${e}`));
}

export async function messageRoutes(app: FastifyInstance) {
  // conversations, newest first, with "Ask anyone" always on top
  app.get("/api/messages", async () => {
    const dms = await sql`SELECT DISTINCT ON (m.persona_id) m.persona_id, m.author,
          CASE WHEN m.image IS NOT NULL AND m.body = '' THEN '📷 Photo' ELSE m.body END AS body, m.created_at, p.name, p.handle, p.data->'visuals'->>'color' AS color,
          (SELECT count(*)::int FROM messages u WHERE u.persona_id = m.persona_id AND NOT u.room AND u.author <> 'me' AND u.read_at IS NULL) AS unread
        FROM messages m JOIN personas p ON p.id = m.persona_id WHERE NOT m.room ORDER BY m.persona_id, m.id DESC`;
    const [last] = await sql`SELECT m.author, CASE WHEN m.image IS NOT NULL AND m.body = '' THEN '📷 Photo' ELSE m.body END AS body, m.created_at, p.name FROM messages m LEFT JOIN personas p ON p.id = m.author WHERE m.room ORDER BY m.id DESC LIMIT 1`;
    const [{ unread }] = await sql`SELECT count(*)::int AS unread FROM messages WHERE room AND author <> 'me' AND read_at IS NULL`;
    const room = {
      persona_id: "room", name: "Ask anyone", handle: "every creator", color: null, unread,
      author: last ? (last.author === "me" ? "me" : "creator") : "creator",
      body: last ? (last.author === "me" ? last.body : `${last.name}: ${last.body}`) : "Not sure who to ask? Ask here and the right creator answers.",
      created_at: last?.created_at ?? null,
    };
    return [room, ...dms.sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at))];
  });

  const thread = (where: ReturnType<typeof sql>) => sql`
      SELECT m.id, m.author, m.body, m.created_at, c.title AS concept, CASE WHEN m.image IS NULL THEN NULL ELSE '/media/' || m.image END AS image,
        CASE WHEN av.id IS NULL THEN NULL ELSE json_build_object('id', av.id, 'title', av.title, 'duration_s', av.duration_s,
          'thumb', '/media/videos/' || av.id || '/thumb.jpg') END AS answer_video,
        CASE WHEN m.author = 'me' THEN NULL ELSE json_build_object('id', p.id, 'name', p.name, 'handle', p.handle,
          'color', p.data->'visuals'->>'color', 'avatar_url', '/media/avatars/' || p.id || '.png') END AS persona
      FROM messages m LEFT JOIN concepts c ON c.id = m.concept_id LEFT JOIN videos av ON av.id = m.answer_video_id AND av.status = 'ready'
        LEFT JOIN personas p ON p.id = m.author
      WHERE ${where} ORDER BY m.id`;

  app.get<{ Params: { persona: string } }>("/api/messages/:persona", async (req) => {
    const id = req.params.persona;
    if (id === "room") {
      viewing(threadKey.room());
      const rows = await thread(sql`m.room`);
      await sql`UPDATE messages SET read_at = now() WHERE room AND author <> 'me' AND read_at IS NULL`;
      await sql`UPDATE notifications SET read_at = now() WHERE kind = 'room' AND read_at IS NULL`;
      return rows;
    }
    const rows = await thread(sql`m.persona_id = ${id} AND NOT m.room`);
    viewing(threadKey.chat(id));
    await sql`UPDATE messages SET read_at = now() WHERE persona_id = ${id} AND NOT room AND author <> 'me' AND read_at IS NULL`;
    await sql`UPDATE notifications SET read_at = now() WHERE persona_id = ${id} AND read_at IS NULL`;
    return rows;
  });

  // an image comes as base64 in the JSON body, so this route takes bodies up to 20 MB
  app.post<{ Params: { persona: string }; Body: { body: string; clientId?: string; image?: string } }>("/api/messages/:persona", { bodyLimit: 20 * 1024 * 1024 }, async (req, reply) => {
    const body = (req.body?.body ?? "").trim();
    const upload = req.body?.image || null;
    if (!body && !upload) return reply.code(400).send({ error: "empty" });
    const room = req.params.persona === "room";
    // in the room, a message is filed under whoever answered last until it's routed
    const [target] = room
      ? await sql`SELECT coalesce((SELECT author FROM messages WHERE room AND author <> 'me' ORDER BY id DESC LIMIT 1),
          (SELECT id FROM personas WHERE style NOT IN ('review', 'bite') ORDER BY id LIMIT 1)) AS id`
      : await sql`SELECT id FROM personas WHERE id = ${req.params.persona}`;
    if (!target) return reply.code(404).send({ error: "no such creator" });
    const [m] = await sql`
      INSERT INTO messages (persona_id, author, body, client_id, room) VALUES (${target.id}, 'me', ${body}, ${req.body.clientId ?? null}, ${room})
      ON CONFLICT (client_id) DO UPDATE SET body = EXCLUDED.body
      RETURNING id, author, body, created_at, image, (xmax = 0) AS inserted`;
    if (m.inserted && upload) {
      try {
        m.image = await saveImage(upload, `m-${m.id}`);
        await sql`UPDATE messages SET image = ${m.image} WHERE id = ${m.id}`;
      } catch (e) {
        await sql`DELETE FROM messages WHERE id = ${m.id}`;
        app.log.warn(e, "image upload unreadable");
        return reply.code(400).send({ error: "couldn't read that image" });
      }
    }
    if (m.image) m.image = `/media/${m.image}`;
    if (m.inserted) {
      answerMessage(m.id, (x) => app.log.info(x)).catch((e) => app.log.error(e, room ? "room reply failed" : "dm reply failed"));
    }
    return m;
  });
}
