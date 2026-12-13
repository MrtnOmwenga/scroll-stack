// Loads curriculum/*.yaml into the database. Safe to re-run: upserts everything.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { CURRICULUM } from "../paths.ts";
import { sql } from "./index.ts";

type Concept = { t: string; pre?: string[]; kind?: string };
const graph = parse(readFileSync(join(CURRICULUM, "concepts.yaml"), "utf8"));
const cast = parse(readFileSync(join(CURRICULUM, "personas.yaml"), "utf8"));
const personas = cast.personas;
// reviewers live in the same table (videos and comments point at them) but own no concepts
const reviewers = cast.reviewers ?? {};
const biteHosts = cast.bite_hosts ?? {};
const questions = parse(readFileSync(join(CURRICULUM, "placement.yaml"), "utf8")).questions;

const concepts = new Map<string, Concept & { track: string }>();
for (const [track, items] of Object.entries<Record<string, Concept>>(graph.concepts)) {
  for (const [id, c] of Object.entries(items)) concepts.set(id, { ...c, track });
}

// depth = longest prerequisite chain
const depth = new Map<string, number>();
const d = (id: string): number => {
  if (depth.has(id)) return depth.get(id)!;
  const pre = concepts.get(id)!.pre ?? [];
  const v = pre.length ? 1 + Math.max(...pre.map(d)) : 0;
  depth.set(id, v);
  return v;
};

// owner: concept-prefix overrides beat track ownership (same rule as build.py)
const owner = (id: string, track: string): string => {
  for (const [pid, p] of Object.entries<any>(personas))
    if ((p.owns.concepts ?? []).some((px: string) => id.startsWith(px))) return pid;
  for (const [pid, p] of Object.entries<any>(personas)) if ((p.owns.tracks ?? []).includes(track)) return pid;
  throw new Error(`no persona owns ${id}`);
};

await sql.begin(async (tx) => {
  let pos = 0;
  for (const [id, t] of Object.entries<any>(graph.tracks)) {
    await tx`INSERT INTO tracks (id, name, optional, sources, position)
      VALUES (${id}, ${t.name}, ${!!t.optional}, ${tx.json(t.sources)}, ${pos++})
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, optional = EXCLUDED.optional,
        sources = EXCLUDED.sources, position = EXCLUDED.position`;
  }
  for (const [id, p] of Object.entries<any>(personas)) {
    await tx`INSERT INTO personas (id, name, handle, style, data)
      VALUES (${id}, ${p.name}, ${p.handle}, ${p.style}, ${tx.json(p)})
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, handle = EXCLUDED.handle,
        style = EXCLUDED.style, data = EXCLUDED.data`;
  }
  for (const [id, r] of Object.entries<any>(reviewers)) {
    await tx`INSERT INTO personas (id, name, handle, style, data)
      VALUES (${id}, ${r.name}, ${r.handle}, 'review', ${tx.json({ ...r, role: "reviewer" })})
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, handle = EXCLUDED.handle,
        style = EXCLUDED.style, data = EXCLUDED.data`;
  }
  for (const [id, r] of Object.entries<any>(biteHosts)) {
    await tx`INSERT INTO personas (id, name, handle, style, data)
      VALUES (${id}, ${r.name}, ${r.handle}, 'bite', ${tx.json({ ...r, role: "bite" })})
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, handle = EXCLUDED.handle,
        style = EXCLUDED.style, data = EXCLUDED.data`;
  }
  for (const [id, c] of concepts) {
    await tx`INSERT INTO concepts (id, track_id, title, kind, persona_id, depth)
      VALUES (${id}, ${c.track}, ${c.t}, ${c.kind ?? "concept"}, ${owner(id, c.track)}, ${d(id)})
      ON CONFLICT (id) DO UPDATE SET track_id = EXCLUDED.track_id, title = EXCLUDED.title,
        kind = EXCLUDED.kind, persona_id = EXCLUDED.persona_id, depth = EXCLUDED.depth`;
  }
  await tx`DELETE FROM concept_edges`;
  for (const [id, c] of concepts)
    for (const p of c.pre ?? []) await tx`INSERT INTO concept_edges (concept_id, prereq_id) VALUES (${id}, ${p})`;
  for (const q of questions) {
    await tx`INSERT INTO quiz_questions (concept_id, question, choices, answer, why, source)
      VALUES (${q.c}, ${q.q}, ${tx.json(q.a)}, ${q.ok}, ${q.why}, 'placement')
      ON CONFLICT (concept_id, question) DO UPDATE SET choices = EXCLUDED.choices,
        answer = EXCLUDED.answer, why = EXCLUDED.why`;
  }
});

const [{ n }] = await sql`SELECT count(*)::int AS n FROM concepts`;
const [{ q }] = await sql`SELECT count(*)::int AS q FROM quiz_questions`;
console.log(`seeded ${n} concepts, ${Object.keys(personas).length} personas, ${Object.keys(reviewers).length} reviewers, ${Object.keys(biteHosts).length} bite hosts, ${q} questions`);
await sql.end();
