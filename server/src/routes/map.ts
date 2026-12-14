// Data for the study room's concept map: every concept with what's known about it, plus the prerequisite edges.
import type { FastifyInstance } from "fastify";
import { sql } from "../db/index.ts";

export async function mapRoutes(app: FastifyInstance) {
  app.get("/api/map", async () => {
    const [tracks, concepts, edges] = await Promise.all([
      sql`SELECT id, name, optional FROM tracks ORDER BY position`,
      sql`
        SELECT c.id, c.title, c.track_id, c.depth, c.persona_id, m.level, r.due_at, r.interval_d,
          u.level AS understanding,
          (SELECT count(*)::int FROM videos v WHERE v.concept_id = c.id AND v.status = 'ready' AND v.type NOT IN ('review', 'bite', 'answer')) AS videos,
          (SELECT count(*)::int FROM videos v WHERE v.concept_id = c.id AND v.status = 'ready' AND v.type NOT IN ('review', 'bite', 'answer')
             AND EXISTS (SELECT 1 FROM watch_events e WHERE e.video_id = v.id AND e.completed)) AS watched_videos,
          EXISTS (SELECT 1 FROM videos v WHERE v.concept_id = c.id AND v.status NOT IN ('ready', 'failed')) AS making,
          (SELECT count(*)::int FROM parked_questions q WHERE q.concept_id = c.id AND q.answered_video_id IS NULL) AS waiting,
          EXISTS (SELECT 1 FROM concept_pulls l WHERE l.concept_id = c.id) AS pulled
        FROM concepts c
        LEFT JOIN mastery m ON m.concept_id = c.id
        LEFT JOIN review_schedule r ON r.concept_id = c.id
        LEFT JOIN concept_understanding u ON u.concept_id = c.id
        ORDER BY c.depth, c.id`,
      sql`SELECT concept_id, prereq_id FROM concept_edges`,
    ]);
    const known = (c: (typeof concepts)[number]) => c.level === "known" || c.level === "likely_known" || c.watched_videos > 0;
    const byId = new Map(concepts.map((c) => [c.id, c]));
    const prereqs = new Map<string, string[]>();
    for (const e of edges) prereqs.set(e.concept_id, [...(prereqs.get(e.concept_id) ?? []), e.prereq_id]);
    const now = Date.now();
    // one status per concept, most urgent first
    const status = (c: (typeof concepts)[number]) => {
      const watched = c.watched_videos > 0;
      if (watched && c.due_at && new Date(c.due_at).getTime() <= now) return "due";
      if (c.understanding === "confused" || c.understanding === "partial" || (watched && c.level === "shaky")) return "shaky";
      if (c.making || (c.videos > c.watched_videos)) return "in_progress";
      if (watched && (c.interval_d ?? 0) >= 21) return "mastered";
      if (watched) return "in_review";
      if (c.level === "known" || c.level === "likely_known") return "known";
      if ((prereqs.get(c.id) ?? []).every((p) => { const x = byId.get(p); return x && known(x); })) return "next";
      return "not_started";
    };
    return {
      tracks,
      concepts: concepts.map((c) => ({ ...c, status: status(c), watched: c.watched_videos > 0 })),
      edges: edges.map((e) => [e.concept_id, e.prereq_id]),
    };
  });

  app.get<{ Params: { id: string } }>("/api/map/:id/understanding", async (req) => {
    const [u] = await sql`SELECT level, summary, gaps, revisit_days, reason, assessed_at FROM concept_understanding WHERE concept_id = ${req.params.id}`;
    return u ?? null;
  });

  // questions I asked before reaching this concept, waiting for its video
  app.get<{ Params: { id: string } }>("/api/map/:id/waiting", async (req) =>
    sql`SELECT question, created_at FROM parked_questions WHERE concept_id = ${req.params.id} AND answered_video_id IS NULL ORDER BY id`);

  app.get<{ Params: { id: string } }>("/api/map/:id", async (req) => {
    return sql`
      SELECT v.id, v.title, v.type, v.persona_id, v.created_at, p.name AS persona, p.data->'visuals'->>'color' AS color,
        EXISTS (SELECT 1 FROM watch_events e WHERE e.video_id = v.id AND e.completed) AS watched
      FROM videos v JOIN personas p ON p.id = v.persona_id WHERE v.concept_id = ${req.params.id} AND v.status = 'ready' ORDER BY v.id`;
  });
}
