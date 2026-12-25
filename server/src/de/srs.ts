// Spaced schedule for the German course. One row per concept ('concept:<id>') and per open mistake ('mistake:<id>').
// Ladder: 1 d → 3 d → 7 d → 21 d → 60 d → 120 d. Right moves one step up, wrong goes back to the first step.
// A concept on the last step counts as mastered: it still comes back, just rarely (the app's version of Anki pruning).
// Mistakes: wrong answer → due tomorrow; two right in a row (in new sentences) → resolved, and the concept takes over.
import { sql } from "../db/index.ts";

export const LADDER = [1, 3, 7, 21, 60, 120];

export async function schedule(key: string, right: boolean) {
  const [cur] = await sql`SELECT step, reps, lapses, updated_at > now() - interval '1 hour' AS recent FROM de_schedule WHERE key = ${key}`;
  // a scene asks about one concept several times: only the first right answer within the hour moves it up a step
  // (a wrong one always counts)
  if (right && cur?.recent && cur.reps > 0) {
    await sql`UPDATE de_schedule SET reps = reps + 1 WHERE key = ${key}`;
    return;
  }
  const step = right ? Math.min((cur ? cur.step + 1 : 0), LADDER.length - 1) : 0;
  const days = LADDER[step];
  await sql`INSERT INTO de_schedule (key, due_at, step, reps, lapses)
    VALUES (${key}, now() + ${days + " days"}::interval, ${step}, ${right ? 1 : 0}, ${right ? 0 : 1})
    ON CONFLICT (key) DO UPDATE SET due_at = EXCLUDED.due_at, step = EXCLUDED.step,
      reps = de_schedule.reps + ${right ? 1 : 0}, lapses = de_schedule.lapses + ${right ? 0 : 1}, updated_at = now()`;
}

/** First contact with a concept (a new round taught it): due tomorrow, unless it's already scheduled. */
export async function introduce(concept: string) {
  await sql`INSERT INTO de_schedule (key, due_at, step) VALUES (${"concept:" + concept}, now() + interval '1 day', 0)
    ON CONFLICT (key) DO NOTHING`;
}

/** A wrong answer: a mistake record due tomorrow; the concept also goes back to the first step. */
export async function mistake(m: { cardId: string; concept?: string; prompt: string; given?: string; correct: string }) {
  const [row] = await sql`INSERT INTO de_mistakes (card_id, concept, prompt, given, correct)
    VALUES (${m.cardId}, ${m.concept ?? null}, ${m.prompt}, ${m.given ?? null}, ${m.correct}) RETURNING id`;
  await sql`INSERT INTO de_schedule (key, due_at) VALUES (${"mistake:" + row.id}, now() + interval '20 hours')`;
  if (m.concept) await schedule("concept:" + m.concept, false);
  return row.id as number;
}

/** A review card answered for an open mistake. */
export async function mistakeReviewed(id: number, right: boolean) {
  const [m] = await sql`UPDATE de_mistakes SET streak = ${right ? sql`streak + 1` : 0} WHERE id = ${id} RETURNING streak, concept`;
  if (!m) return;
  if (right && m.streak >= 2) {
    await sql`UPDATE de_mistakes SET resolved = true WHERE id = ${id}`;
    await sql`DELETE FROM de_schedule WHERE key = ${"mistake:" + id}`;
  } else {
    await sql`UPDATE de_schedule SET due_at = now() + ${right ? "3 days" : "20 hours"}::interval, updated_at = now()
      WHERE key = ${"mistake:" + id}`;
  }
}
