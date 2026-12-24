// After I comment on a concept's videos (and the creators have replied), Haiku reads the whole conversation plus
// my quiz answers on it and judges how well I understand it. That decides when the concept comes back (the review
// schedule) and what its next review should target (see video/recap.ts, which reads the gaps and my comments).
import { LEARNER } from "./learner.ts";
import { z } from "zod";
import { sql } from "./db/index.ts";
import { HAIKU, json } from "./llm.ts";

const Assessment = z.object({
  level: z.enum(["solid", "partial", "confused"]),
  summary: z.string().describe("1-2 sentences: what they clearly understand"),
  gaps: z.array(z.string()).describe("0-3 specific misconceptions or open questions, each one short sentence; [] if none"),
  revisit_in_days: z.number().describe("When this should come back for review, 0.5 to 45 days"),
  reason: z.string().describe("One sentence on why that timing"),
});
export type Assessment = z.infer<typeof Assessment>;

const SYSTEM = `You judge how well a learner understands one computer-science concept, from what they wrote in the
comments under short educational videos about it (their questions, their answers to pinned questions, and the AI
creators' replies), plus their quiz answers on it.
The learner: ${LEARNER}

- "solid": their own words show they can explain or apply it correctly; any question they asked goes beyond the basics.
- "partial": the core is right but a detail is shaky, or their question shows a specific hole.
- "confused": a core misconception, or they asked about the basics of the concept itself.
Judge only from evidence; asking a good question is not a sign of confusion by itself, and replies by the creators are
not the learner's understanding.

Timing (revisit_in_days): confused 0.5-1, partial 1-3, solid 7-21; longer (up to 45) only if they've also been right
on quizzes before. Gaps must be specific enough that a reviewer can address each in one or two sentences.`;

/** Concepts where I've commented since the last assessment and the thread has settled (replies had time to land). */
async function pending() {
  return sql<{ concept_id: string }[]>`
    SELECT concept_id FROM (
      SELECT coalesce(c.concept_id, v.concept_id) AS concept_id, max(c.created_at) AS last FROM comments c JOIN videos v ON v.id = c.video_id
      LEFT JOIN concept_understanding u ON u.concept_id = coalesce(c.concept_id, v.concept_id)
      WHERE c.author = 'me' AND c.id > coalesce(u.last_comment_id, 0) GROUP BY 1
      UNION ALL
      -- direct messages to a creator, tagged with a concept when the creator replied
      SELECT m.concept_id, max(m.created_at) AS last FROM messages m
      LEFT JOIN concept_understanding u ON u.concept_id = m.concept_id
      WHERE m.author = 'me' AND m.concept_id IS NOT NULL AND m.id > coalesce(u.last_message_id, 0) GROUP BY m.concept_id
      UNION ALL
      -- "lost me here" taps on its videos
      SELECT l.concept_id, max(l.created_at) AS last FROM lost_marks l
      LEFT JOIN concept_understanding u ON u.concept_id = l.concept_id
      WHERE l.id > coalesce(u.last_mark_id, 0) GROUP BY l.concept_id
    ) x
    -- a question about a concept I haven't reached waits for that concept's video (parked.ts)
    WHERE EXISTS (SELECT 1 FROM videos v WHERE v.concept_id = x.concept_id AND v.status = 'ready' AND v.type NOT IN ('review', 'bite', 'answer'))
    GROUP BY concept_id HAVING max(last) < now() - interval '20 minutes'`;
}

export async function assess(conceptId: string): Promise<Assessment | null> {
  const [c] = await sql`SELECT title FROM concepts WHERE id = ${conceptId}`;
  const thread = await sql`
    SELECT v.id AS video_id, v.title, cm.id, cm.parent_id, cm.author, cm.body, p.name
    FROM comments cm JOIN videos v ON v.id = cm.video_id LEFT JOIN personas p ON p.id = cm.author
    WHERE coalesce(cm.concept_id, v.concept_id) = ${conceptId} ORDER BY v.id, cm.id`;
  const mine = thread.filter((t) => t.author === "me");
  // direct-message exchanges about this concept: my tagged messages plus the creator's reply right after each
  const dms = await sql`
    SELECT m.id, m.author, m.body || CASE WHEN m.image IS NULL THEN '' ELSE ' [sent an image' || coalesce(': ' || m.image_note, '') || ']' END AS body,
      p.name, m.persona_id FROM messages m JOIN personas p ON p.id = m.persona_id
    WHERE m.persona_id IN (SELECT persona_id FROM messages WHERE concept_id = ${conceptId} AND author = 'me')
    ORDER BY m.id`;
  const taggedIds = new Set((await sql`SELECT id FROM messages WHERE concept_id = ${conceptId} AND author = 'me'`).map((r) => r.id));
  const dmLines: string[] = [];
  dms.forEach((m, i) => {
    if (m.author === "me" && taggedIds.has(m.id)) {
      dmLines.push(`- LEARNER (to ${m.name}): ${m.body}`);
      const next = dms[i + 1];
      if (next && next.author !== "me") dmLines.push(`  ↳ ${next.name} (creator): ${next.body}`);
    }
  });
  const lost = await sql`SELECT l.id, l.position_s, l.excerpt, v.title FROM lost_marks l JOIN videos v ON v.id = l.video_id
    WHERE l.concept_id = ${conceptId} ORDER BY l.id`;
  if (!mine.length && !dmLines.length && !lost.length) return null;
  const quiz = await sql`
    SELECT q.question, q.choices->>a.chosen AS chosen, a.correct, a.answered_at
    FROM feed_answers a JOIN quiz_questions q ON q.id = a.question_id
    WHERE q.concept_id = ${conceptId} ORDER BY a.id DESC LIMIT 8`;
  const [prev] = await sql`SELECT level, summary, gaps FROM concept_understanding WHERE concept_id = ${conceptId}`;

  let lastVideo = -1;
  const lines: string[] = [];
  for (const t of thread) {
    if (t.video_id !== lastVideo) lines.push(`\nVideo "${t.title}":`);
    lastVideo = t.video_id;
    lines.push(`${t.parent_id ? "  ↳ " : "- "}${t.author === "me" ? "LEARNER" : `${t.name} (creator)`}: ${t.body}`);
  }
  const content = `Concept: ${c.title}
Comment threads (oldest first):${lines.join("\n") || " (none)"}
${dmLines.length ? `\nDirect messages about it:\n${dmLines.join("\n")}` : ""}
${lost.length ? `\n"Lost me here" taps (the learner tapped this at a moment they stopped following; no words of their own, so it says which part didn't land, not why):\n${lost.map((l) => `- "${l.title}" at ${Math.round(l.position_s)}s, while the video said: ${l.excerpt}`).join("\n")}` : ""}

Quiz answers on this concept (newest first):
${quiz.map((q) => `- ${q.correct ? "right" : "wrong"}: "${q.question}" → ${q.chosen ?? "(no answer)"}`).join("\n") || "(none)"}
${prev ? `\nPrevious assessment: ${prev.level}. ${prev.summary} Gaps then: ${(prev.gaps as string[]).join("; ") || "none"}` : ""}`;

  const a = await json({ purpose: `understanding:${conceptId}`, model: HAIKU, system: SYSTEM, schema: Assessment, effort: "medium", maxTokens: 3000, messages: [{ role: "user", content }] });
  const days = Math.min(45, Math.max(0.5, a.revisit_in_days));
  const lastComment = Math.max(0, ...mine.map((m) => m.id));
  const lastMessage = Math.max(0, ...taggedIds);
  const lastMark = Math.max(0, ...lost.map((l) => l.id));

  await sql`INSERT INTO concept_understanding (concept_id, level, summary, gaps, revisit_days, reason, last_comment_id, last_message_id, last_mark_id)
    VALUES (${conceptId}, ${a.level}, ${a.summary}, ${sql.json(a.gaps)}, ${days}, ${a.reason}, ${lastComment}, ${lastMessage}, ${lastMark})
    ON CONFLICT (concept_id) DO UPDATE SET level = EXCLUDED.level, summary = EXCLUDED.summary, gaps = EXCLUDED.gaps,
      revisit_days = EXCLUDED.revisit_days, reason = EXCLUDED.reason, assessed_at = now(),
      last_comment_id = greatest(concept_understanding.last_comment_id, EXCLUDED.last_comment_id),
      last_message_id = greatest(concept_understanding.last_message_id, EXCLUDED.last_message_id),
      last_mark_id = greatest(concept_understanding.last_mark_id, EXCLUDED.last_mark_id)`;
  // the AI's timing replaces the schedule; a confused/partial verdict also marks the concept shaky on the map
  await sql`INSERT INTO review_schedule (concept_id, due_at, interval_d)
    VALUES (${conceptId}, now() + ${days + " days"}::interval, ${days})
    ON CONFLICT (concept_id) DO UPDATE SET due_at = EXCLUDED.due_at, interval_d = EXCLUDED.interval_d`;
  await sql`INSERT INTO mastery (concept_id, level, source) VALUES (${conceptId}, ${a.level === "solid" ? "known" : "shaky"}, 'comments')
    ON CONFLICT (concept_id) DO UPDATE SET level = EXCLUDED.level, source = 'comments', updated_at = now()`;
  return { ...a, revisit_in_days: days };
}

/** Run from the worker tick. */
export async function assessPending(log: (m: string) => void) {
  for (const { concept_id } of await pending()) {
    try {
      const a = await assess(concept_id);
      if (a) log(`[understanding] ${concept_id}: ${a.level}, back in ${a.revisit_in_days} d (${a.gaps.length} gaps)`);
    } catch (e) {
      log(`[understanding] ${concept_id} failed: ${e}`);
    }
  }
}

/** For review scripts: my comments on the concept and the latest verdict. */
export async function understandingBrief(conceptId: string): Promise<{ text: string; level: string | null }> {
  const [u] = await sql`SELECT level, summary, gaps FROM concept_understanding WHERE concept_id = ${conceptId}`;
  const mine = await sql`
    SELECT body FROM (
      SELECT cm.body, cm.created_at FROM comments cm JOIN videos v ON v.id = cm.video_id WHERE coalesce(cm.concept_id, v.concept_id) = ${conceptId} AND cm.author = 'me'
      UNION ALL
      SELECT m.body, m.created_at FROM messages m WHERE m.concept_id = ${conceptId} AND m.author = 'me'
    ) x ORDER BY created_at DESC LIMIT 6`;
  const lost = await sql`SELECT excerpt FROM lost_marks WHERE concept_id = ${conceptId} ORDER BY id DESC LIMIT 4`;
  if (!u && !mine.length && !lost.length) return { text: "", level: null };
  const parts = mine.length ? ["\n\nWhat the viewer asked or said about this concept, in comments and direct messages (newest first):", ...mine.map((m) => `- "${m.body}"`)] : ["\n"];
  if (lost.length) parts.push(`Moments where they tapped "lost me here" (re-explain these parts another way; don't mention the tap):\n${lost.map((l) => `- ${l.excerpt}`).join("\n")}`);
  if (u) {
    parts.push(`Assessment of their understanding: ${u.level}. ${u.summary}`);
    if ((u.gaps as string[]).length) parts.push(`Gaps to address (pick the most important; answer it plainly, don't quote them back):\n${(u.gaps as string[]).map((g) => `- ${g}`).join("\n")}`);
  }
  parts.push("Aim this review at what they asked or got wrong, while keeping your format.");
  return { text: parts.join("\n"), level: u?.level ?? null };
}
