// What a creator knows when replying: the last few turns of this conversation, plus "topic memory", everything
// relevant to the question's concept from anywhere in the app. Conversations hop between topics but learning is
// organised by topic, so a topic's history beats a long window of one chat. See docs/decisions/001-topic-memory.md.
import { sql } from "./db/index.ts";

/** Turns of the current conversation sent with every reply. Measured on real threads: references reach back 1-3. */
export const WINDOW = 6;

// a message that's more than just tags ("#later" on its own says nothing about what was asked)
const hasText = (col: ReturnType<typeof sql>) => sql`btrim(regexp_replace(${col}, '(^|\\s)[#@][\\w-]+', ' ', 'g')) <> ''`;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
type Turn = { id: number; author: string; body: string; name: string | null; image?: string | null; image_note?: string | null };
// an image I sent shows as its one-line description (written by the creator who first saw it)
const imageText = (t: { author: string; image?: string | null; image_note?: string | null }) =>
  t.image ? ` [${t.author === "me" ? "sent an image" : "drew a picture"}${t.image_note ? `: ${t.image_note}` : ""}]` : "";
const line = (t: Turn) => `${t.author === "me" ? "Viewer" : t.name ?? t.author}: ${t.body}${imageText(t)}`;

/**
 * The recent turns of a conversation, oldest first, ending with `upTo` itself.
 * Comments: the reply chain from the thread's first comment down to this one (the thread's opener is always kept,
 * since it's often the pinned question). Messages: the chat with that creator, or the Ask anyone room.
 */
export async function recentTurns(at: { commentId: number } | { messageId: number }): Promise<Turn[]> {
  if ("commentId" in at) {
    const chain = await sql<Turn[]>`
      WITH RECURSIVE up AS (
        SELECT id, parent_id, author, body, image, image_note, 0 AS d FROM comments WHERE id = ${at.commentId}
        UNION ALL SELECT c.id, c.parent_id, c.author, c.body, c.image, c.image_note, up.d + 1 FROM comments c JOIN up ON c.id = up.parent_id)
      SELECT up.id, up.author, up.body, up.image, up.image_note, p.name FROM up LEFT JOIN personas p ON p.id = up.author ORDER BY up.d DESC`;
    const last = chain.slice(-WINDOW);
    return chain.length > WINDOW ? [chain[0], ...last] : last;
  }
  const [m] = await sql`SELECT persona_id, room FROM messages WHERE id = ${at.messageId}`;
  const rows = await sql<Turn[]>`
    SELECT m.id, m.author, m.body, m.image, m.image_note, p.name FROM messages m LEFT JOIN personas p ON p.id = m.author
    WHERE m.id <= ${at.messageId} AND (${m.room} AND m.room OR NOT ${m.room} AND NOT m.room AND m.persona_id = ${m.persona_id})
    ORDER BY m.id DESC LIMIT ${WINDOW}`;
  return rows.reverse();
}

export const turnsText = (turns: Turn[]) => turns.map(line).join("\n");

/**
 * Everything the app knows about me and this concept, for a reply or an answer video:
 * - the latest assessment of my understanding (level, summary, specific gaps)
 * - what the videos I've watched on it said (their takeaways)
 * - my earlier questions about it, from comments, direct messages and the room, each with the reply it got
 *   (skipping the ones already in the conversation window)
 * Empty when there's nothing yet. Capped so it stays a few hundred tokens.
 */
export async function topicMemory(conceptId: string | null, skip: { commentIds?: number[]; messageIds?: number[] } = {}, until = new Date()): Promise<string> {
  if (!conceptId) return "";
  const [c] = await sql`SELECT title FROM concepts WHERE id = ${conceptId}`;
  if (!c) return "";
  const [u] = await sql`SELECT level, summary, gaps FROM concept_understanding WHERE concept_id = ${conceptId}`;
  const videos = await sql`
    SELECT v.title, v.script->>'takeaway' AS takeaway, p.name FROM videos v JOIN personas p ON p.id = v.persona_id
    WHERE v.concept_id = ${conceptId} AND v.status = 'ready' AND v.type NOT IN ('bite')
      AND EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = v.id)
    ORDER BY v.id DESC LIMIT 4`;
  // my questions about this concept anywhere, newest first, each with the first reply to it
  const skipC = [0, ...(skip.commentIds ?? [])]; // never empty, so the array's type is known
  const skipM = [0, ...(skip.messageIds ?? [])];
  const asked = await sql<{ at: Date; where: string; q: string; who: string | null; a: string | null }[]>`
    SELECT * FROM (
      SELECT cm.created_at AS at, 'a comment on "' || v.title || '"' AS where, cm.body AS q, p.name AS who, r.body AS a
      FROM comments cm JOIN videos v ON v.id = cm.video_id
      LEFT JOIN LATERAL (SELECT body, author FROM comments x WHERE x.parent_id = cm.id AND x.author <> 'me' ORDER BY x.id LIMIT 1) r ON true
      LEFT JOIN personas p ON p.id = r.author
      WHERE cm.author = 'me' AND coalesce(cm.concept_id, v.concept_id) = ${conceptId} AND cm.id <> ALL(${skipC})
        AND cm.created_at <= ${until} AND ${hasText(sql`cm.body`)}
      UNION ALL
      SELECT m.created_at, CASE WHEN m.room THEN 'Ask anyone' ELSE 'a message to ' || pm.name END,
        m.body || CASE WHEN m.image IS NULL THEN '' ELSE ' [sent an image' || coalesce(': ' || m.image_note, '') || ']' END, p.name, r.body
      FROM messages m JOIN personas pm ON pm.id = m.persona_id
      LEFT JOIN LATERAL (SELECT body, author FROM messages x WHERE x.id > m.id AND x.author <> 'me' AND x.room = m.room
        AND (m.room OR x.persona_id = m.persona_id) ORDER BY x.id LIMIT 1) r ON true
      LEFT JOIN personas p ON p.id = r.author
      WHERE m.author = 'me' AND m.concept_id = ${conceptId} AND m.id <> ALL(${skipM})
        AND m.created_at <= ${until} AND (m.image IS NOT NULL OR ${hasText(sql`m.body`)})
    ) x ORDER BY at DESC LIMIT 6`;
  if (!u && !videos.length && !asked.length) return "";

  const parts = [`\n\nWhat the app knows about the viewer and "${c.title}" (use it: build on it, don't repeat what didn't land, don't quote it back):`];
  if (u) {
    parts.push(`- Their understanding, assessed from what they've asked: ${u.level}. ${u.summary}`);
    if ((u.gaps as string[]).length) parts.push(`- Gaps: ${(u.gaps as string[]).join("; ")}`);
  }
  if (videos.length) parts.push(`- Videos they've watched on it: ${videos.map((v) => `"${v.title}" by ${v.name}${v.takeaway ? ` (takeaway: ${v.takeaway})` : ""}`).join("; ")}`);
  if (asked.length) {
    parts.push("- Earlier questions about it (newest first):");
    for (const x of asked) parts.push(`  • In ${x.where}: "${clip(x.q, 240)}"${x.a ? `\n    ${x.who ?? "Creator"} replied: "${clip(x.a, 240)}"` : ""}`);
  }
  return parts.join("\n");
}
