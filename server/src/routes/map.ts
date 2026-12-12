// Data for the study room's concept map: every concept with what's known about it, plus the prerequisite edges.
import type { FastifyInstance } from "fastify";
import { sql } from "../db/index.ts";

export async function mapRoutes(app: FastifyInstance) {
  app.get("/api/map", async () => {
    const [tracks, concepts, edges] = await Promise.all([
      sql`SELECT id, name, optional FROM tracks ORDER BY position`,
      sql`
        SELECT c.id, c.title, c.track_id, c.depth, c.persona_id, m.level, r.due_at,
          (SELECT count(*)::int FROM videos v WHERE v.concept_id = c.id AND v.status = 'ready') AS videos,
          EXISTS (SELECT 1 FROM watch_events e JOIN videos v ON v.id = e.video_id WHERE v.concept_id = c.id) AS watched
        FROM concepts c
        LEFT JOIN mastery m ON m.concept_id = c.id
        LEFT JOIN review_schedule r ON r.concept_id = c.id
        ORDER BY c.depth, c.id`,
      sql`SELECT concept_id, prereq_id FROM concept_edges`,
    ]);
    return { tracks, concepts, edges: edges.map((e) => [e.concept_id, e.prereq_id]) };
  });

  app.get<{ Params: { id: string } }>("/api/map/:id", async (req) => {
    return sql`
      SELECT v.id, v.title, v.type, v.persona_id, v.created_at,
        EXISTS (SELECT 1 FROM watch_events e WHERE e.video_id = v.id) AS watched
      FROM videos v WHERE v.concept_id = ${req.params.id} AND v.status = 'ready' ORDER BY v.id`;
  });
}
