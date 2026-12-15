// Which concept a question is about, and what to do when it runs ahead of the curriculum.
//
// Every question I write (comment or direct message) is tagged with the concept it's mainly about. Usually that's the
// video's own concept, but a question under a binary search video can be about B-trees.
//
// A question about a concept I haven't reached yet is "parked": the creator gives a short intuition-level answer and
// says the full version is coming. When that concept's video is written, it opens with my old question and answers it
// properly, and the creator replies under my original comment with the video.
//   #later  parks a question even when the creator would have answered it now.
//   #now    makes that concept (and any prerequisites I haven't seen) next in line, instead of waiting its turn.
import { z } from "zod";
import { sql } from "./db/index.ts";
import { HAIKU, json } from "./llm.ts";
import { notify } from "./push.ts";
import { withImage } from "./images.ts";

let listCache: string | null = null;
export async function conceptList() {
  if (listCache) return listCache;
  const rows = await sql`SELECT c.id, c.title, t.name AS track FROM concepts c JOIN tracks t ON t.id = c.track_id ORDER BY t.position, c.depth`;
  return (listCache = rows.map((r) => `${r.id}: ${r.title} (${r.track.split(":")[0]})`).join("\n"));
}

const Tag = z.object({ concept_id: z.string().nullable().describe("Id of the concept the question is mainly about, or null") });

/**
 * The concept a question is mainly about. `home` is the concept of the video it was asked under: the answer unless
 * the question is clearly about another concept. Without one (direct messages), null when nothing fits well.
 */
export async function tagConcept(question: string, home: string | null, context = "", image?: string | null): Promise<string | null> {
  const r = await json({
    purpose: "tag-concept",
    model: HAIKU,
    system: "You tag a learner's question with the computer-science concept it is mainly about, from a fixed list.",
    schema: Tag,
    effort: "low",
    maxTokens: 1000,
    messages: [{
      role: "user",
      content: withImage(`${context ? `${context}\n\n` : ""}Question: "${question}"
${home ? `It was asked under a video on "${home}". Return ${home} unless the question is mainly about a different concept in the list (for example asking how a later or neighbouring topic works); then return that one.`
  : "Return the closest concept, or null if none fits well."}

Concepts (id: title (track)):
${await conceptList()}`, image),
    }],
  });
  const id = r.concept_id ?? home;
  if (!id) return null;
  const [ok] = await sql`SELECT 1 FROM concepts WHERE id = ${id}`;
  return ok ? id : home;
}

/** True when I haven't reached this concept: no main video on it yet, and the placement quiz didn't show I know it. */
export async function isAhead(conceptId: string) {
  const [r] = await sql`
    SELECT coalesce(m.level IN ('known', 'likely_known', 'shaky'), false) AS met,
      EXISTS (SELECT 1 FROM videos v WHERE v.concept_id = c.id AND v.type NOT IN ('review', 'bite', 'answer') AND v.status <> 'failed') AS has_video
    FROM concepts c LEFT JOIN mastery m ON m.concept_id = c.id WHERE c.id = ${conceptId}`;
  return !!r && !r.met && !r.has_video;
}

export type Route = { conceptId: string | null; park: boolean; pulled: boolean; ahead: boolean; title: string | null; before: string[] };

/** Titles of the prerequisites (direct or not) I haven't met yet, which the planner makes before a pulled concept. */
async function missingPrereqs(conceptId: string) {
  const rows = await sql<{ title: string }[]>`
    WITH RECURSIVE up(id) AS (
      SELECT prereq_id FROM concept_edges WHERE concept_id = ${conceptId}
      UNION SELECT e.prereq_id FROM concept_edges e JOIN up ON e.concept_id = up.id)
    SELECT c.title FROM up JOIN concepts c ON c.id = up.id LEFT JOIN mastery m ON m.concept_id = c.id
    WHERE coalesce(m.level IN ('known', 'likely_known', 'shaky'), false) = false
      AND NOT EXISTS (SELECT 1 FROM videos v WHERE v.concept_id = c.id AND v.type NOT IN ('review', 'bite', 'answer') AND v.status <> 'failed')
    ORDER BY c.depth`;
  return rows.map((r) => r.title);
}

/**
 * Tag a question and decide whether to park it. `tags`: the question's #later / #now.
 * Parking needs a concept; #now only pulls a concept I haven't reached (one I have already has its video).
 */
export async function route(question: string, home: string | null, tags: { later: boolean; now: boolean }, context = "", image?: string | null): Promise<Route> {
  const conceptId = await tagConcept(question, home, context, image).catch(() => home);
  if (!conceptId) return { conceptId, park: false, pulled: false, ahead: false, title: null, before: [] };
  const ahead = await isAhead(conceptId);
  const [c] = await sql`SELECT title FROM concepts WHERE id = ${conceptId}`;
  const pulled = tags.now && ahead;
  if (pulled) await sql`INSERT INTO concept_pulls (concept_id) VALUES (${conceptId}) ON CONFLICT DO NOTHING`;
  return { conceptId, park: ahead || tags.later, pulled, ahead, title: c.title, before: pulled ? await missingPrereqs(conceptId) : [] };
}

export async function park(r: Route, question: string, at: { commentId?: number; messageId?: number; personaId?: string }) {
  if (!r.park || !r.conceptId) return false;
  // a question already waiting on this concept means the viewer has been told it's saved; don't say it again
  const [waiting] = await sql`SELECT 1 FROM parked_questions WHERE concept_id = ${r.conceptId} AND answered_video_id IS NULL LIMIT 1`;
  await sql`INSERT INTO parked_questions (concept_id, question, comment_id, message_id, persona_id)
    VALUES (${r.conceptId}, ${question}, ${at.commentId ?? null}, ${at.messageId ?? null}, ${at.personaId ?? null})`;
  return !waiting;
}

/** What the creator is told when a question is parked, so the reply gives the short version and says what's coming. */
export function parkNote(r: Route, first = true): string {
  if (!r.park) return "";
  if (!r.ahead)
    return `\n\nThe viewer tagged this #later: they want it saved for a coming video on "${r.title}" rather than answered in full now. Give a one or two sentence pointer, then say you've saved the question and a coming video on it will answer it properly.`;
  if (!first && !r.pulled)
    return `\n\nThis is about "${r.title}", which the viewer hasn't reached yet in the app. They've already been told a video on it is coming and their questions are saved, so don't mention that again; just answer. If the question is practical (setting up or using a tool, a decision at work), answer it in full. Only if it can't be understood without the missing background, give the intuition in plain words.`;
  return `\n\nThis question is about "${r.title}", which the viewer hasn't reached yet in the app.
If the question is practical (setting up or using a tool, how to do something at work, a decision they have to make), answer it in full: they can use the answer now, and missing theory doesn't stop them. Only if it can't be understood without the missing background, give a short intuition-level answer instead: the core idea in plain words, true but simplified. Either way, say once, briefly, that the full version is coming in its own video, ${
    !r.pulled ? "and that you've saved their question so that video starts with it"
    : !r.before.length ? "which is being made now and will be in their feed soon, opening with their question"
    : `which is now next in line, right after ${r.before.length <= 3 ? `videos on ${r.before.join(", ")}` : `${r.before.length} shorter topics it builds on (such as ${r.before.slice(-2).join(" and ")})`}, and it will open with their question`
  }. Don't make it sound like a brush-off.`;
}

/**
 * The question a message is asking. A reply that's only tags ("#later") refers to my last question before it:
 * up the comment thread, or earlier in the chat.
 */
export async function questionText(clean: string, at: { commentId?: number; messageId?: number; room?: boolean; personaId?: string }) {
  if (clean) return clean;
  const strip = (b: string) => b.replace(/(^|\s)[#@][\w-]+/g, " ").replace(/\s+/g, " ").trim();
  if (at.commentId) {
    const up = await sql<{ author: string; body: string }[]>`
      WITH RECURSIVE up(id, parent_id, author, body, depth) AS (
        SELECT id, parent_id, author, body, 0 FROM comments WHERE id = ${at.commentId}
        UNION ALL SELECT c.id, c.parent_id, c.author, c.body, up.depth + 1 FROM comments c JOIN up ON c.id = up.parent_id)
      SELECT author, body FROM up WHERE depth > 0 ORDER BY depth`;
    for (const c of up) if (c.author === "me" && strip(c.body)) return strip(c.body);
  } else if (at.messageId) {
    const prev = await sql<{ body: string }[]>`SELECT body FROM messages WHERE author = 'me' AND id < ${at.messageId}
      AND (${!!at.room} AND room OR NOT ${!!at.room} AND NOT room AND persona_id = ${at.personaId ?? ""}) ORDER BY id DESC LIMIT 5`;
    for (const m of prev) if (strip(m.body)) return strip(m.body);
  }
  return clean;
}

/** Open questions on a concept, oldest first, for its next video to open with. */
export async function parkedFor(conceptId: string) {
  return sql<{ id: number; question: string; days: number }[]>`
    SELECT id, question, floor(extract(epoch FROM now() - created_at) / 86400)::int AS days
    FROM parked_questions WHERE concept_id = ${conceptId} AND answered_video_id IS NULL ORDER BY id LIMIT 3`;
}

/** The brief line for a script: open with the old question(s) and answer them. */
export function parkedBrief(qs: { question: string; days: number }[]) {
  if (!qs.length) return "";
  const ago = (d: number) => (d <= 0 ? "earlier today" : d === 1 ? "yesterday" : d < 14 ? `${d} days ago` : `${Math.round(d / 7)} weeks ago`);
  return `\nThe viewer asked about this before they'd reached it, and was promised this video would answer it:
${qs.map((q) => `- "${q.question}" (${ago(q.days)})`).join("\n")}
Use that as the hook: open by recalling their question in your own words ("You asked ${ago(qs[0].days)} …"), and make
sure the video answers it fully by the end. Keep it about this concept; don't turn the whole video into the answer.`;
}

/**
 * A main video answering parked questions is ready: mark them answered, and the creator replies under each
 * original comment (or in that chat) with the video.
 */
export async function deliverParked(ids: number[], videoId: number) {
  if (!ids.length) return;
  const qs = await sql`UPDATE parked_questions SET answered_video_id = ${videoId} WHERE id = ANY(${ids}) AND answered_video_id IS NULL RETURNING *`;
  const [v] = await sql`SELECT v.title, v.persona_id, p.name FROM videos v JOIN personas p ON p.id = v.persona_id WHERE v.id = ${videoId}`;
  for (const q of qs) {
    const mine = "Here's the full answer I promised. It's the video's opening question.";
    if (q.comment_id) {
      const body = mine;
      const [c] = await sql`SELECT video_id, concept_id FROM comments WHERE id = ${q.comment_id}`;
      if (!c) continue;
      const [r] = await sql`INSERT INTO comments (video_id, parent_id, author, body, answer_video_id, concept_id)
        VALUES (${c.video_id}, ${q.comment_id}, ${v.persona_id}, ${body}, ${videoId}, ${q.concept_id}) RETURNING id`;
      await notify({ kind: "reply", title: `${v.name} answered your question`, body: v.title, videoId: c.video_id, commentId: r.id });
    } else if (q.persona_id) {
      const body = q.persona_id === v.persona_id ? mine : `${v.name}'s new video answers this in full. It opens with your question.`;
      const [orig] = await sql`SELECT room FROM messages WHERE id = ${q.message_id}`;
      const room = !!orig?.room;
      await sql`INSERT INTO messages (persona_id, author, body, concept_id, answer_video_id, room)
        VALUES (${q.persona_id}, ${q.persona_id}, ${body}, ${q.concept_id}, ${videoId}, ${room})`;
      await notify(room ? { kind: "room", title: "Your question has its video", body: v.title, room: true }
        : { kind: "dm", title: `Your question has its video`, body: v.title, personaId: q.persona_id });
    }
  }
}
