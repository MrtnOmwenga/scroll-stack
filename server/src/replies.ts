// Creators reply to my comments. The video's owner answers first; a guest creator from a related
// field may add a second angle (max 2 guest comments per video). Runs in the background.
import { LEARNER } from "./learner.ts";
import { z } from "zod";
import { sql } from "./db/index.ts";
import { json, text } from "./llm.ts";
import { notify } from "./push.ts";
import { recentTurns, topicMemory, turnsText } from "./memory.ts";
import { DrawField, MEDIA_RULE, draw } from "./video/draw.ts";
import { withImage } from "./images.ts";

const SYSTEM = `You play an AI "creator" persona replying in the comment section of a short educational video in a personal app that teaches computer science.
The viewer: ${LEARNER}
Their comments are questions, confusions, or answers to a pinned question.

How to reply:
- Stay in the persona's voice and style, but clarity beats character.
- Answer the actual question directly in the first sentence. Then add at most what's needed to make it click: an analogy, a tiny example, or a correction.
- If they answered a pinned question: say whether they're right, what's missing, and why.
- Comment-length: 25-90 words, up to about 150 when the question needs it; cover everything they asked. Plain text, no headings, no markdown lists, no emoji spam (one is fine).
- Be precise and honest. If something is subtle or "it depends", say what it depends on.
- Never condescend. They're smart, just new to this part.
- Give the complete answer. Your personality may describe how you run videos or reviews (leaving a step for them
  to fill in, setting puzzles); in a reply, keep your voice but drop those habits: never hold back the key step,
  never end on "something's missing" or a riddle. End with at most one short question, and only if it helps.
${MEDIA_RULE}`;

const Decision = z.object({
  reply: z.string(),
  draw: DrawField,
  guest: z.string().nullable(),
  guest_angle: z.string().nullable(),
  image_note: z.string().nullable().default(null)
    .describe("Only if the viewer's comment has an image: one plain line saying what it shows, kept so later replies know. Otherwise null"),
});

/**
 * Reply to a comment of mine. `by`: a creator I @named, who answers instead of the video's creator.
 * `note`: extra instructions for this reply, e.g. that the question runs ahead of the curriculum (parked.ts).
 */
export async function replyTo(commentId: number, by?: string | null, note = "", forceDraw = false) {
  const [c] = await sql`SELECT id, video_id, body, concept_id, image FROM comments WHERE id = ${commentId}`;
  const image: string | null = c.image;
  const [v] = await sql`
    SELECT v.id, v.title, v.script, v.persona_id, v.concept_id, co.title AS concept, p.data AS persona
    FROM videos v JOIN concepts co ON co.id = v.concept_id JOIN personas p ON p.id = v.persona_id WHERE v.id = ${c.video_id}`;
  const [{ guests }] = await sql`SELECT count(*)::int AS guests FROM comments WHERE video_id = ${v.id} AND author NOT IN ('me', ${v.persona_id})`;

  // guests: creators owning a concept directly linked to this one
  const candidates = await sql`
    SELECT DISTINCT p.id, p.name, p.data->>'tagline' AS tagline, p.data->'chimes_in' AS chimes
    FROM concept_edges e JOIN concepts c2 ON c2.id = CASE WHEN e.concept_id = ${v.concept_id} THEN e.prereq_id ELSE e.concept_id END
    JOIN personas p ON p.id = c2.persona_id
    WHERE (e.concept_id = ${v.concept_id} OR e.prereq_id = ${v.concept_id}) AND p.id <> ${v.persona_id}`;
  const allGuests = await sql`SELECT id, name, data->>'tagline' AS tagline, data->'chimes_in' AS chimes FROM personas WHERE id <> ${v.persona_id}`;
  const pool = candidates.length ? candidates : allGuests;

  // main videos and bites keep their script as scenes; reviews and answers as one spoken body plus a closing question
  // this thread's last few turns, plus what the app knows about the question's topic from anywhere (memory.ts)
  const turns = await recentTurns({ commentId: c.id });
  const s = v.script;
  const narration = Array.isArray(s.scenes) ? (s.scenes as { narration: string }[]).map((x) => x.narration).join(" ") : [s.body, s.ask].filter(Boolean).join(" ");
  const context = `Video: "${v.title}" on "${v.concept}"
What the video said: ${narration}
Takeaway: ${s.takeaway ?? s.question ?? ""}

This thread, latest turns (oldest first):
${turnsText(turns.slice(0, -1)) || "(it's a new comment)"}

The viewer's new comment to answer: "${c.body}"${image ? "\n(The image above is attached to it. Answer about what it actually shows; if part of it is unreadable, say which part.)" : ""}${await topicMemory(c.concept_id ?? v.concept_id, { commentIds: turns.map((t) => t.id) })}`;
  let p = v.persona;
  let author = v.persona_id;
  if (by && by !== v.persona_id) {
    const [named] = await sql`SELECT id, data FROM personas WHERE id = ${by}`;
    if (named) {
      p = named.data;
      author = named.id;
    }
  }
  const decision = await json({
    purpose: `reply:${v.id}`,
    system: SYSTEM,
    schema: Decision,
    effort: "low",
    maxTokens: 4000,
    messages: [{
      role: "user",
      content: withImage(`You are ${p.name} (${p.handle}), ${p.style ?? ""}. ${String(p.personality ?? "").trim()}${author !== v.persona_id ? `
The viewer @mentioned you in ${v.persona.name}'s comment section, so you answer this one.` : ""}

${context}
${note}

Write your reply. Then decide whether ONE other creator should add a second angle: only if their field gives a genuinely different, helpful explanation (not a repeat)${guests >= 2 ? " — the video already has two guest comments, so set guest to null" : ""}.
Possible guests: ${pool.map((g) => `${g.id} (${g.name}: ${g.tagline}; chimes in on ${(g.chimes ?? []).join(", ")})`).join(" | ")}
Set guest to their id and guest_angle to one sentence describing the angle, or both null.`, image),
    }],
  });
  if (image && decision.image_note) await sql`UPDATE comments SET image_note = ${decision.image_note} WHERE id = ${c.id}`;

  const [own] = await sql`INSERT INTO comments (video_id, parent_id, author, body, concept_id) VALUES (${v.id}, ${c.id}, ${author}, ${decision.reply}, ${c.concept_id}) RETURNING id`;
  await notify({ kind: "reply", title: `${p.name} replied`, body: decision.reply.slice(0, 140), videoId: v.id, commentId: own.id });
  // a picture follows the text when the creator chose one, or I asked with #draw
  const what = decision.draw ?? (forceDraw ? "Whatever best shows the answer to the viewer's question" : null);
  if (what) {
    draw({ key: `c${own.id}`, question: c.body, reply: decision.reply, what, image, persona: { id: author, name: p.name, handle: p.handle, color: p.visuals.color } })
      .then((d) => d && sql`UPDATE comments SET image = ${d.path}, image_note = ${d.caption} WHERE id = ${own.id}`)
      .catch((e) => console.warn(`drawing for comment ${own.id} failed: ${e}`));
  }

  if (!note && decision.guest && guests < 2 && decision.guest !== v.persona_id && decision.guest !== author) {
    const [g] = await sql`SELECT id, data FROM personas WHERE id = ${decision.guest}`;
    if (!g) return;
    const gp = g.data;
    const reply = await text({
      purpose: `reply-guest:${v.id}`,
      system: SYSTEM,
      effort: "low",
      maxTokens: 3000,
      messages: [{
        role: "user",
        content: `You are ${gp.name} (${gp.handle}), ${gp.style}. ${gp.personality.trim()}
You're a guest in ${p.name}'s comment section. ${p.name} already replied: "${decision.reply}"
Add a second angle from your field: ${decision.guest_angle}. Don't repeat ${p.name}. You may address the viewer directly.

${context}

Reply with the comment text only.`,
      }],
    });
    const [gc] = await sql`INSERT INTO comments (video_id, parent_id, author, body, concept_id) VALUES (${v.id}, ${c.id}, ${g.id}, ${reply}, ${c.concept_id}) RETURNING id`;
    await notify({ kind: "reply", title: `${gp.name} added another angle`, body: reply.slice(0, 140), videoId: v.id, commentId: gc.id });
  }
}
