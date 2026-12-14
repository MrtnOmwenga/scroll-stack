// Decides what to make next, from the mastery map and what's already been made or reacted to.
//
// - A concept is "satisfied" when it's known/likely known, or I liked a video on it.
// - A concept is "seen" when it's satisfied or shaky, or I watched a video on it.
// - Frontier = not satisfied, no live video yet, and every prerequisite is seen.
// - Concepts pulled forward with "#now" (parked.ts) come first, each after whichever of its prerequisites I haven't seen.
// - Then pick round-robin across tracks (track order), shallowest first; optional tracks only when nothing else is left.
// - Video type: patterns -> pattern, tips -> tip, compares -> compare, shaky -> deep, otherwise intro.
import { sql } from "../db/index.ts";
import type { VideoType } from "./schema.ts";

export type Plan = { conceptId: string; title: string; track: string; type: VideoType };

export async function planNext(n: number): Promise<Plan[]> {
  const concepts = await sql<{ id: string; title: string; track_id: string; kind: string; depth: number; level: string | null; position: number; optional: boolean }[]>`
    SELECT c.id, c.title, c.track_id, c.kind, c.depth, m.level, t.position, t.optional
    FROM concepts c JOIN tracks t ON t.id = c.track_id LEFT JOIN mastery m ON m.concept_id = c.id`;
  const edges = await sql<{ concept_id: string; prereq_id: string }[]>`SELECT concept_id, prereq_id FROM concept_edges`;
  const vids = await sql<{ concept_id: string; status: string; liked: boolean | null; watched: boolean }[]>`
    SELECT v.concept_id, v.status, r.liked,
      EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = v.id) AS watched
    FROM videos v LEFT JOIN reactions r ON r.video_id = v.id`;

  const liked = new Set(vids.filter((v) => v.liked).map((v) => v.concept_id));
  const watched = new Set(vids.filter((v) => v.watched).map((v) => v.concept_id));
  const hasVideo = new Set(vids.filter((v) => v.status !== "failed").map((v) => v.concept_id));
  const byId = new Map(concepts.map((c) => [c.id, c]));
  const satisfied = (id: string) => ["known", "likely_known"].includes(byId.get(id)!.level ?? "") || liked.has(id);
  const seen = (id: string) => satisfied(id) || byId.get(id)!.level === "shaky" || watched.has(id);
  const prereqs = new Map<string, string[]>();
  for (const e of edges) (prereqs.get(e.concept_id) ?? prereqs.set(e.concept_id, []).get(e.concept_id)!).push(e.prereq_id);

  // A prerequisite that will appear earlier in this same batch counts as seen, so a batch can build a short chain.
  const planned = new Set<string>();
  const ready = (c: (typeof concepts)[number]) =>
    !satisfied(c.id) && !hasVideo.has(c.id) && !planned.has(c.id) &&
    (prereqs.get(c.id) ?? []).every((p) => seen(p) || planned.has(p));

  const typeOf = (c: (typeof concepts)[number]): VideoType =>
    c.track_id === "patterns" ? "pattern" : c.kind === "tip" ? "tip" : c.kind === "compare" ? "compare" : c.level === "shaky" ? "deep" : "intro";

  const out: Plan[] = [];
  // pulled concepts first, each preceded by its unseen prerequisites (deepest chain first, so the order teaches)
  for (const { concept_id } of await sql<{ concept_id: string }[]>`SELECT concept_id FROM concept_pulls ORDER BY created_at`) {
    if (!byId.has(concept_id) || hasVideo.has(concept_id) || satisfied(concept_id)) {
      await sql`DELETE FROM concept_pulls WHERE concept_id = ${concept_id}`;
      continue;
    }
    const chain: string[] = [];
    const visit = (id: string) => {
      if (chain.includes(id)) return;
      for (const p of prereqs.get(id) ?? []) if (!seen(p) && !hasVideo.has(p)) visit(p);
      chain.push(id);
    };
    visit(concept_id);
    for (const id of chain) {
      if (out.length >= n) break;
      if (planned.has(id)) continue;
      const c = byId.get(id)!;
      planned.add(id);
      out.push({ conceptId: id, title: c.title, track: c.track_id, type: typeOf(c) });
    }
  }
  const trackOrder = [...new Set([...concepts].sort((a, b) => a.position - b.position).map((c) => c.track_id))];
  let guard = 0;
  while (out.length < n && guard++ < 50) {
    let added = false;
    for (const optionalPass of [false, true]) {
      if (optionalPass && added) break;
      for (const t of trackOrder) {
        if (out.length >= n) break;
        const pick = concepts
          .filter((c) => c.track_id === t && c.optional === optionalPass && ready(c))
          .sort((a, b) => a.depth - b.depth || a.id.localeCompare(b.id))[0];
        if (!pick) continue;
        planned.add(pick.id);
        out.push({ conceptId: pick.id, title: pick.title, track: t, type: typeOf(pick) });
        added = true;
      }
    }
    if (!added) break;
  }
  return out;
}
