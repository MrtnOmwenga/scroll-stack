// Daily report for the laptop tutor: DE_DATA/reports/YYYY-MM-DD.md, rewritten after every finished round, so the
// laptop always finds today's state. The laptop pulls these into tutor/app-reports/ and logs the mistakes in
// progress.md, like the tablet's side reports.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "../db/index.ts";
import { glosses } from "./gloss.ts";
import { DE_DATA } from "./content.ts";
import { TZ } from "./next.ts";

export async function writeReport(day?: string) {
  const [{ d }] = day ? [{ d: day }] : await sql`SELECT to_char(now() AT TIME ZONE ${TZ}, 'YYYY-MM-DD') AS d`;
  const from = sql`(${d}::date::timestamp AT TIME ZONE ${TZ})`;
  const to = sql`((${d}::date + 1)::timestamp AT TIME ZONE ${TZ})`;
  const [byKind, rounds, mistakes, lookups, laptop, redo] = await Promise.all([
    sql`SELECT kind, count(*)::int AS n, count(*) FILTER (WHERE correct)::int AS right FROM de_answers
      WHERE answered_at >= ${from} AND answered_at < ${to} GROUP BY kind ORDER BY kind`,
    sql`SELECT round_id, unit FROM de_progress WHERE done_at >= ${from} AND done_at < ${to} ORDER BY done_at`,
    sql`SELECT concept, prompt, given, correct FROM de_mistakes WHERE created_at >= ${from} AND created_at < ${to} ORDER BY id`,
    sql`SELECT word, count(*)::int AS n FROM de_lookups WHERE at >= ${from} AND at < ${to} GROUP BY word ORDER BY n DESC, word`,
    sql`SELECT m.body, t.card_id, t.concept FROM de_messages m JOIN de_threads t ON t.id = m.thread_id
      WHERE m.for_laptop AND m.created_at >= ${from} AND m.created_at < ${to} ORDER BY m.id`,
    sql`SELECT DISTINCT concept FROM de_mistakes m WHERE m.created_at >= ${from} AND m.created_at < ${to} AND concept IS NOT NULL
      AND (SELECT count(*) FROM de_review_pool p WHERE p.concept = m.concept) < 3`,
  ]);
  const lines = [`# App report ${d}`, ""];
  const total = byKind.reduce((a, r) => a + r.n, 0);
  lines.push(`**Cards answered:** ${total}${total ? " (" + byKind.map((r) => `${r.kind} ${r.right}/${r.n}`).join(", ") + ")" : ""}`);
  lines.push(`**New rounds finished:** ${rounds.length ? rounds.map((r) => r.round_id).join(", ") : "none"}`, "");
  if (mistakes.length) {
    lines.push("## Mistakes", "| Concept | Prompt | Given | Correct |", "|---|---|---|---|");
    for (const m of mistakes) lines.push(`| ${m.concept ?? ""} | ${m.prompt} | ${m.given ?? ""} | ${m.correct} |`);
    lines.push("");
  }
  if (lookups.length) lines.push("## Words looked up", lookups.map((l) => `${l.word}${l.n > 1 ? ` (${l.n}×)` : ""}`).join(", "), "");
  // glosses are stamped in UTC; the day is Nairobi's (UTC+3)
  const local = (iso: string) => new Date(new Date(iso).getTime() + 3 * 3600_000).toISOString().slice(0, 10);
  const newGlosses = glosses().filter((g) => local(g.at) === d);
  if (newGlosses.length)
    lines.push("## Not in wortschatz yet (explained by the app; add them)", "| German | English | Note |", "|---|---|---|",
      ...newGlosses.map((g) => `| ${g.de} | ${g.en} | ${g.note} |`), "");
  if (laptop.length) {
    lines.push("## Saved for the laptop");
    for (const q of laptop) lines.push(`- ${q.body}${q.concept ? ` *(concept ${q.concept})*` : ""}`);
    lines.push("");
  }
  const harvested = await sql`SELECT concept, card->>'type' AS type, coalesce(card->>'text', card->>'prompt', card->>'q', card->>'sentence') AS what
    FROM de_review_pool WHERE source = 'harvest' AND created_at >= ${from} AND created_at < ${to} ORDER BY created_at`;
  if (harvested.length)
    lines.push("## Review cards made from his look-ups and questions", ...harvested.map((h) => `- ${h.concept} (${h.type}): ${h.what}`), "");
  if (redo.length) lines.push("## Review pool needs more cards for", redo.map((r) => r.concept).join(", "), "");
  mkdirSync(join(DE_DATA, "reports"), { recursive: true });
  writeFileSync(join(DE_DATA, "reports", `${d}.md`), lines.join("\n"));
  return d as string;
}
