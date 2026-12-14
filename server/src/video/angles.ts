// Follow-ups: further videos on a concept you've already met, each bringing NEW information.
// Re-explaining the same idea another way is what reviews are for (video/review.ts), never this.
//
// - Haiku plans a concept's angles once, the first time it's a candidate: anywhere from none
//   (a small idea that's fully covered) to many (a pattern with lots of classic problems).
// - A concept is a candidate when you've shown interest (liked it, or commented), you're not shaky
//   on it (shaky means it needs reviews, not more material), its last video is watched, and it
//   hasn't had a new video in the last 3 days. Candidates are ranked by that interest.
import { LEARNER } from "../learner.ts";
import { z } from "zod";
import { sql } from "../db/index.ts";
import { HAIKU, json } from "../llm.ts";

export type Angle = { id: number; kind: string; title: string; brief: string };

const AngleList = z.object({
  angles: z.array(
    z.object({
      kind: z.enum(["apply", "problem", "pitfall", "internals", "compare"]),
      title: z.string().describe("Short working title, 60 characters max"),
      brief: z.string().describe("Two or three sentences: what this video teaches that the earlier videos did not"),
    }),
  ),
});

const SYSTEM = `You plan follow-up videos for a personal short-video app that teaches computer science to one person.
The viewer: ${LEARNER}
The viewer has already watched the video(s) below on this concept.

A follow-up must teach something NEW about the concept. Never plan a re-explanation, recap, or the same idea from
a different angle: a separate review system does that. Kinds of follow-up:
- apply: a real problem this solves at work or in well-known systems, worked through
- problem: one classic practice problem (interview-style for patterns), solved step by step
- pitfall: an edge case, failure mode or common bug, and how to handle it
- internals: what happens underneath that the earlier video skipped
- compare: when to use this versus one specific neighbouring concept

Plan as many as the concept genuinely deserves, in the order they should be watched. Small or self-contained ideas
may deserve none or one. Rich ones (a pattern with many classic problems, a core database mechanism) may deserve
up to 10. Each must be clearly distinct from the earlier videos and from the other angles. Don't pad.`;

/** Plan a concept's follow-up angles once (stored even when Haiku decides there are none). */
export async function planAngles(conceptId: string): Promise<number> {
  const [c] = await sql`SELECT c.title, c.kind, t.name AS track FROM concepts c JOIN tracks t ON t.id = c.track_id WHERE c.id = ${conceptId}`;
  const vids = await sql`SELECT type, title, script FROM videos WHERE concept_id = ${conceptId} AND type NOT IN ('review', 'bite', 'answer') AND status = 'ready' ORDER BY id`;
  const next = await sql`SELECT c.title FROM concept_edges e JOIN concepts c ON c.id = e.concept_id WHERE e.prereq_id = ${conceptId} LIMIT 8`;
  const brief = `Concept: "${c.title}" (track: ${c.track}${c.kind !== "concept" ? `, kind: ${c.kind}` : ""})
Later concepts that get their own videos (don't plan these as follow-ups): ${next.map((r) => r.title).join("; ") || "-"}

Videos already watched on this concept:
${vids
  .map((v) => `### ${v.type}: ${v.title}\nTakeaway: ${v.script.takeaway}\n${v.script.scenes.map((s: { narration: string }) => s.narration).join(" ")}`)
  .join("\n\n")}`;
  const r = await json({ purpose: `angles:${conceptId}`, model: HAIKU, system: SYSTEM, schema: AngleList, effort: "medium", maxTokens: 6000, messages: [{ role: "user", content: brief }] });
  const angles = r.angles.slice(0, 10);
  await sql.begin(async (tx) => {
    for (const [i, a] of angles.entries())
      await tx`INSERT INTO concept_angles (concept_id, kind, title, brief, position) VALUES (${conceptId}, ${a.kind}, ${a.title}, ${a.brief}, ${i})`;
    await tx`INSERT INTO concept_angle_plans (concept_id) VALUES (${conceptId}) ON CONFLICT DO NOTHING`;
  });
  return angles.length;
}

/** Up to n follow-ups to make now, best candidates first. Plans angles for new candidates on the way. */
export async function nextFollowUps(n: number, log = console.log): Promise<{ conceptId: string; angle: Angle }[]> {
  if (n <= 0) return [];
  const cands = await sql<{ concept_id: string; score: number; planned: boolean }[]>`
    SELECT c.id AS concept_id,
      (2 * count(*) FILTER (WHERE r.liked)
       + least(2, (SELECT count(*) FROM comments cm JOIN videos v2 ON v2.id = cm.video_id
                   WHERE v2.concept_id = c.id AND cm.author = 'me'))
       + CASE WHEN c.track_id = 'patterns' THEN 1 ELSE 0 END)::int AS score,
      EXISTS (SELECT 1 FROM concept_angle_plans ap WHERE ap.concept_id = c.id) AS planned
    FROM concepts c
    JOIN videos v ON v.concept_id = c.id AND v.type NOT IN ('review', 'bite', 'answer') AND v.status = 'ready'
    LEFT JOIN reactions r ON r.video_id = v.id
    LEFT JOIN mastery m ON m.concept_id = c.id
    WHERE coalesce(m.level, '') <> 'shaky'
    GROUP BY c.id, c.track_id
    -- every video on it watched, none made in the last 3 days
    HAVING bool_and(EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = v.id AND w.completed))
       AND max(v.created_at) < now() - interval '3 days'
    ORDER BY score DESC, max(v.created_at)`;
  const out: { conceptId: string; angle: Angle }[] = [];
  for (const c of cands) {
    if (out.length >= n) break;
    if (c.score < 2) continue; // a like, or two comments; watching alone isn't enough interest
    if (!c.planned) {
      try {
        const k = await planAngles(c.concept_id);
        log(`[followups] ${c.concept_id}: planned ${k} angles`);
      } catch (e) {
        log(`[followups] planning ${c.concept_id} failed: ${e}`);
        continue;
      }
    }
    const [a] = await sql<Angle[]>`
      SELECT id, kind, title, brief FROM concept_angles WHERE concept_id = ${c.concept_id} AND video_id IS NULL ORDER BY position LIMIT 1`;
    if (a) out.push({ conceptId: c.concept_id, angle: a });
  }
  return out;
}
