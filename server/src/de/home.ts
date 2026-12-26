// The home screen and the progress map: what's next (and how long it takes), what's due, the last mistakes, the week,
// and how far along the level (A2) is.
//
// Level progress: every lesson of syllabus.yaml has sections (A, B, C, Test). A section counts as its share of the
// steps done (rounds in units with that lesson + section). Sections with no content written yet count 0; lessons marked
// done (finished on the laptop before the app) count fully. Percent = sections done / all sections of the level.
import { sql } from "../db/index.ts";
import { content, minutes } from "./content.ts";
import { plan, position, stepInfo, TZ, type StepInfo } from "./next.ts";

export type SectionState = { id: string; title: string; done: number; total: number; state: "done" | "now" | "open" | "todo" };
export type SyllabusView = {
  level: string; percent: number; sectionsDone: number; sections: number;
  here: { lesson: number; section: string } | null;
  lessons: { lesson: number; title: string; emoji: string; page?: number; state: "done" | "now" | "todo"; sections: SectionState[] }[];
};

export async function syllabusView(): Promise<SyllabusView | null> {
  const c = content();
  if (!c.syllabus) return null;
  const done = new Set((await sql`SELECT round_id FROM de_progress`).map((r) => r.round_id as string));
  const { next } = await position();
  const here = next && next.unit.section !== "R" ? { lesson: next.unit.lesson, section: next.unit.section } : null;
  let sum = 0;
  let count = 0;
  const lessons = c.syllabus.lessons.map((l) => {
    const sections = l.sections.map((s): SectionState => {
      const rounds = c.units.filter((u) => u.lesson === l.lesson && u.section === s.id).flatMap((u) => u.rounds);
      const d = l.done ? Math.max(1, rounds.length) : rounds.filter((r) => done.has(r.id)).length;
      const total = l.done ? Math.max(1, rounds.length) : rounds.length;
      const isHere = here?.lesson === l.lesson && here.section === s.id;
      const state = total > 0 && d >= total ? "done" : isHere ? "now" : d > 0 ? "open" : "todo";
      sum += total ? d / total : 0;
      count++;
      return { id: s.id, title: s.title, done: d, total, state };
    });
    const state = sections.every((s) => s.state === "done") ? "done" : sections.some((s) => s.state !== "todo") ? "now" : "todo";
    return { lesson: l.lesson, title: l.title, emoji: l.emoji, page: l.page, state, sections } as const;
  });
  return { level: c.syllabus.level, percent: count ? Math.round((sum / count) * 100) : 0, sectionsDone: Math.floor(sum), sections: count,
    here, lessons };
}

export async function home() {
  const p = await plan("normal");
  const next: StepInfo | null = p.pos.next ? stepInfo(p.pos.next.unit, p.pos.next.round) : null;
  // reviews: about 6 cards a round, ~30 s a card
  const reviewMin = p.due ? Math.max(2, Math.round(Math.min(p.due, 6) * 0.5)) : 0;
  const mistakes = await sql`SELECT prompt, given, correct FROM de_mistakes WHERE NOT resolved ORDER BY created_at DESC LIMIT 3`;
  const [week] = await sql`SELECT count(DISTINCT (answered_at AT TIME ZONE ${TZ})::date)::int AS days,
      count(*)::int AS n, count(*) FILTER (WHERE correct)::int AS right
    FROM de_answers WHERE answered_at > now() - interval '7 days'`;
  // what comes after the next step (to see the size of what's ahead)
  const c = content();
  const all = c.units.flatMap((u) => u.rounds.map((r) => ({ u, r })));
  const i = next ? all.findIndex((x) => x.r.id === next.roundId) : -1;
  const after = i >= 0 && all[i + 1] ? stepInfo(all[i + 1].u, all[i + 1].r) : null;
  return {
    recommend: p.wantNew ? "new" : p.due ? "review" : "new",
    reason: p.reason,
    next, after,
    reviews: { due: p.due, minutes: reviewMin },
    mistakes: mistakes.map((m) => ({ prompt: m.prompt as string, given: (m.given as string) ?? "", correct: m.correct as string })),
    week: { days: week.days as number, answers: week.n as number, accuracy: week.n ? Math.round((week.right / week.n) * 100) : null },
    syllabus: await syllabusView(),
    sectionMinutes: next ? sectionMinutesLeft(next) : 0,
  };
}

/** Minutes left in the current section, from the next step on. */
function sectionMinutesLeft(s: StepInfo) {
  const units = content().units.filter((u) => u.lesson === s.lesson && u.section === s.section);
  const rounds = units.flatMap((u) => u.rounds);
  const from = rounds.findIndex((r) => r.id === s.roundId);
  return rounds.slice(Math.max(0, from)).reduce((m, r) => m + minutes(r.cards), 0);
}
