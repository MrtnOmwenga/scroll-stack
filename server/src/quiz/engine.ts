// Adaptive placement quiz. Stateless: everything is recomputed from the session's answers.
//
// - Direct evidence per concept from answers + confidence:
//     all correct & sure -> known; any correct but unsure/guessed, or mixed -> shaky; all wrong -> unknown
// - Inference through the prerequisite graph:
//     known X  => every (transitive) prerequisite of X is likely_known
//     unknown X => every (transitive) dependent of X is likely_unknown
//   likely_known wins conflicts (success deeper in the chain is stronger evidence).
// - Next question: stay on a track for blocks of 3, then move to the track with the fewest questions
//   asked. Within a track, aim at a target depth: start mid-track, go deeper after "correct & sure",
//   shallower after a miss, stay level after a shaky answer. Skip concepts already decided.
// - Optional tracks (frontend) only come up once everything else is exhausted.
import type { Sql } from "../db/index.ts";

export type Level = "known" | "shaky" | "unknown" | "likely_known" | "likely_unknown" | "untested";

type Q = { id: number; concept_id: string; question: string; choices: string[]; answer: number; why: string };
type C = { id: string; track_id: string; depth: number; title: string };
type A = { question_id: number; correct: boolean; confidence: string };

export const MAX_QUESTIONS = 120;
const BLOCK = 3;

export async function loadGraph(sql: Sql) {
  const concepts = await sql<C[]>`SELECT id, track_id, depth, title FROM concepts`;
  const edges = await sql<{ concept_id: string; prereq_id: string }[]>`SELECT concept_id, prereq_id FROM concept_edges`;
  const tracks = await sql<{ id: string; name: string; optional: boolean; position: number }[]>`
    SELECT id, name, optional, position FROM tracks ORDER BY position`;
  const questions = await sql<Q[]>`SELECT id, concept_id, question, choices, answer, why FROM quiz_questions WHERE source = 'placement'`;
  const prereqs = new Map<string, string[]>();
  const dependents = new Map<string, string[]>();
  for (const e of edges) {
    (prereqs.get(e.concept_id) ?? prereqs.set(e.concept_id, []).get(e.concept_id)!).push(e.prereq_id);
    (dependents.get(e.prereq_id) ?? dependents.set(e.prereq_id, []).get(e.prereq_id)!).push(e.concept_id);
  }
  return { concepts: new Map(concepts.map((c) => [c.id, c])), prereqs, dependents, tracks, questions };
}
export type Graph = Awaited<ReturnType<typeof loadGraph>>;

function walk(start: string, next: Map<string, string[]>): Set<string> {
  const seen = new Set<string>();
  const stack = [...(next.get(start) ?? [])];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(next.get(id) ?? []));
  }
  return seen;
}

export function evaluate(g: Graph, answers: A[]) {
  const qById = new Map(g.questions.map((q) => [q.id, q]));
  const per = new Map<string, A[]>();
  for (const a of answers) {
    const c = qById.get(a.question_id)!.concept_id;
    (per.get(c) ?? per.set(c, []).get(c)!).push(a);
  }
  const level = new Map<string, Level>();
  for (const [c, as] of per) {
    if (as.every((a) => a.correct && a.confidence === "sure")) level.set(c, "known");
    else if (as.every((a) => !a.correct)) level.set(c, "unknown");
    else level.set(c, "shaky");
  }
  const likelyKnown = new Set<string>();
  const likelyUnknown = new Set<string>();
  for (const [c, l] of level) {
    if (l === "known") walk(c, g.prereqs).forEach((x) => likelyKnown.add(x));
    if (l === "unknown") walk(c, g.dependents).forEach((x) => likelyUnknown.add(x));
  }
  for (const id of g.concepts.keys()) {
    if (level.has(id)) continue;
    if (likelyKnown.has(id)) level.set(id, "likely_known");
    else if (likelyUnknown.has(id)) level.set(id, "likely_unknown");
  }
  return level;
}

export function nextQuestion(g: Graph, answers: A[], order: A[] = answers) {
  if (answers.length >= MAX_QUESTIONS) return null;
  const level = evaluate(g, answers);
  const asked = new Set(answers.map((a) => a.question_id));
  const qById = new Map(g.questions.map((q) => [q.id, q]));
  const trackOf = (q: Q) => g.concepts.get(q.concept_id)!.track_id;

  // a question is a candidate if unasked and its concept isn't decided yet
  // (shaky concepts with a second question are still worth a second look)
  const open = g.questions.filter((q) => {
    if (asked.has(q.id)) return false;
    const l = level.get(q.concept_id);
    return l === undefined || l === "shaky";
  });
  if (!open.length) return null;

  const byTrack = new Map<string, Q[]>();
  for (const q of open) (byTrack.get(trackOf(q)) ?? byTrack.set(trackOf(q), []).get(trackOf(q))!).push(q);

  const askedPerTrack = new Map<string, number>();
  for (const a of order) {
    const t = trackOf(qById.get(a.question_id)!);
    askedPerTrack.set(t, (askedPerTrack.get(t) ?? 0) + 1);
  }

  // pick the track
  const required = g.tracks.filter((t) => !t.optional && byTrack.has(t.id));
  const pool = required.length ? required : g.tracks.filter((t) => byTrack.has(t.id));
  let track: string | undefined;
  const last = order.at(-1);
  if (last) {
    const lt = trackOf(qById.get(last.question_id)!);
    let run = 0;
    for (let i = order.length - 1; i >= 0 && trackOf(qById.get(order[i].question_id)!) === lt; i--) run++;
    if (run < BLOCK && pool.some((t) => t.id === lt)) track = lt;
  }
  if (!track) {
    track = [...pool].sort(
      (a, b) => (askedPerTrack.get(a.id) ?? 0) - (askedPerTrack.get(b.id) ?? 0) || a.position - b.position,
    )[0].id;
  }

  // target depth within the track
  const trackQs = g.questions.filter((q) => trackOf(q) === track);
  const depths = trackQs.map((q) => g.concepts.get(q.concept_id)!.depth);
  const lo = Math.min(...depths), hi = Math.max(...depths);
  const step = Math.max(1, Math.round((hi - lo) / 4));
  let target = Math.round((lo + hi) / 2);
  for (const a of order) {
    const q = qById.get(a.question_id)!;
    if (trackOf(q) !== track) continue;
    const dpt = g.concepts.get(q.concept_id)!.depth;
    target = a.correct && a.confidence === "sure" ? dpt + step : !a.correct ? dpt - step : dpt;
  }
  const candidates = byTrack.get(track)!;
  candidates.sort(
    (a, b) =>
      Math.abs(g.concepts.get(a.concept_id)!.depth - target) - Math.abs(g.concepts.get(b.concept_id)!.depth - target) ||
      a.id - b.id,
  );
  return { question: candidates[0], remainingEstimate: Math.min(open.length, MAX_QUESTIONS - answers.length) };
}

// Final mastery for every concept: direct + inferred; anything left is "untested".
export function finalLevels(g: Graph, answers: A[]) {
  const level = evaluate(g, answers);
  for (const id of g.concepts.keys()) if (!level.has(id)) level.set(id, "untested");
  return level;
}

// Shuffle choices deterministically per (session, question) so a refresh shows the same order.
export function shuffled(choices: string[], seed: number) {
  const idx = choices.map((_, i) => i);
  let s = seed >>> 0 || 1;
  for (let i = idx.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx.map((i) => ({ i, text: choices[i] }));
}
