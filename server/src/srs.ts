// Spaced repetition, deliberately simple (SM-2 flavoured). One schedule per concept.
//   saved (didn't fully get it)      -> back in ~2 days
//   liked + saved (got it, tricky)   -> back in ~3 days
//   liked only (understood)          -> back in ~7 days, growing by `ease` each successful review
//   quiz card correct                -> interval × ease
//   quiz card wrong                  -> back tomorrow, ease drops a little
//   watched a review to the end      -> interval × 1.5 (min 2 days), mastery unchanged
import { sql } from "./db/index.ts";

type Outcome = "saved" | "both" | "liked" | "quiz_right" | "quiz_wrong" | "reviewed";

export async function review(conceptId: string, outcome: Outcome) {
  const [cur] = await sql`SELECT interval_d, ease, reps, lapses FROM review_schedule WHERE concept_id = ${conceptId}`;
  let interval = cur?.interval_d ?? 0;
  let ease = cur?.ease ?? 2.5;
  let reps = cur?.reps ?? 0;
  let lapses = cur?.lapses ?? 0;
  switch (outcome) {
    case "saved": interval = 2; break;
    case "both": interval = 3; break;
    case "liked": interval = reps ? Math.max(7, interval * ease) : 7; reps++; break;
    case "quiz_right": interval = Math.max(3, interval * ease); reps++; break;
    case "quiz_wrong": interval = 1; ease = Math.max(1.3, ease - 0.2); lapses++; break;
    case "reviewed": interval = Math.max(2, interval * 1.5); break;
  }
  await sql`INSERT INTO review_schedule (concept_id, due_at, interval_d, ease, reps, lapses)
    VALUES (${conceptId}, now() + ${interval + " days"}::interval, ${interval}, ${ease}, ${reps}, ${lapses})
    ON CONFLICT (concept_id) DO UPDATE SET due_at = EXCLUDED.due_at, interval_d = EXCLUDED.interval_d,
      ease = EXCLUDED.ease, reps = EXCLUDED.reps, lapses = EXCLUDED.lapses`;

  if (outcome === "reviewed") return; // passive: no new evidence about mastery
  // reactions also update the mastery map
  const level = outcome === "liked" || outcome === "quiz_right" ? "known" : "shaky";
  await sql`INSERT INTO mastery (concept_id, level, source) VALUES (${conceptId}, ${level}, 'feed')
    ON CONFLICT (concept_id) DO UPDATE SET level = EXCLUDED.level, source = 'feed', updated_at = now()`;
}
