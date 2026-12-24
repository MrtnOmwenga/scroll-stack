import { saveImage } from "../images.ts";
import type { FastifyInstance } from "fastify";
import { sql } from "../db/index.ts";
import { review } from "../srs.ts";
import { replyTo } from "../replies.ts";
import { requestFromComment, tagsIn } from "../video/requests.ts";
import { kick, refill } from "../worker.ts";
import { park, parkNote, questionText, route } from "../parked.ts";
import { recentTurns, turnsText } from "../memory.ts";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { MEDIA } from "../paths.ts";
import { threadKey, viewing } from "../presence.ts";

// a generated profile picture if there is one (media/avatars/<id>.png), else the app draws the initial
const avatarUrl = (id: string) => (existsSync(join(MEDIA, "avatars", `${id}.png`)) ? `/media/avatars/${id}.png` : null);

const QUIZ_EVERY = 6; // a quiz card after every ~6 videos
const BITE_EVERY = 3; // a bite after every 3 videos, and all the rest once the videos run out

const videoRow = sql`
  v.id, v.title, v.type, v.file, v.duration_s, v.pinned_question, v.concept_id, v.ready_at,
  c.title AS concept, t.name AS track,
  json_build_object('id', p.id, 'name', p.name, 'handle', p.handle, 'color', p.data->'visuals'->>'color', 'style', p.style,
    'avatar_url', '/media/avatars/' || p.id || '.png') AS persona,
  coalesce(r.liked, false) AS liked, coalesce(r.saved, false) AS saved,
  (SELECT p2.name FROM videos o JOIN personas p2 ON p2.id = o.persona_id WHERE o.id = v.revisit_of) AS reviewing,
  (SELECT count(*)::int FROM comments cm WHERE cm.video_id = v.id) AS comments`;
const videoJoins = sql`
  JOIN concepts c ON c.id = v.concept_id JOIN tracks t ON t.id = c.track_id JOIN personas p ON p.id = v.persona_id
  LEFT JOIN reactions r ON r.video_id = v.id`;

// scene timing as the renderer lays it out (studio/src/Video.tsx sceneFrames): narration, then PAD_S of silence
const FPS = 30;
const PAD_S = 0.35;

/** What the narration was saying at `pos` seconds: that scene's narration, with the words just heard marked. */
export function narrationAt(file: string, pos: number): string {
  try {
    const props = JSON.parse(readFileSync(join(MEDIA, file.replace(/[^/]+$/, "props.json")), "utf8"));
    const scenes: { narration: string }[] = props.script?.scenes ?? [];
    const audio: { duration: number; think?: number; words?: { text: string; start: number }[] }[] = props.audio ?? [];
    let start = 0;
    for (const [i, a] of audio.entries()) {
      const len = Math.ceil((a.duration + (a.think ?? 0) + PAD_S) * FPS) / FPS;
      if (pos < start + len || i === audio.length - 1) {
        const t = pos - start;
        const heard = (a.words ?? []).filter((w) => w.start <= t).slice(-8).map((w) => w.text).join(" ");
        const said = scenes[i]?.narration ?? "";
        return heard ? `${said} [lost around: "…${heard}"]` : said;
      }
      start += len;
    }
  } catch {}
  return "";
}

/** A video row as the app wants it: with its file and thumbnail URLs. */
const asVideo = (v: Record<string, unknown>) => {
  const file = String(v.file);
  // the file's size lets the phone tell a complete download from a cut-off one
  let bytes: number | undefined;
  try { bytes = statSync(join(MEDIA, file)).size; } catch {}
  return { kind: "video" as const, ...v, bytes, url: `/media/${file}`, thumb: `/media/${file.replace(/[^/]+$/, "thumb.jpg")}` };
};

/**
 * Answer a comment of mine: a #video request, or a creator's reply (parked first if it runs ahead).
 * Runs after the comment is stored, and again at startup for any a restart cut off (resume.ts).
 */
export async function answerComment(commentId: number, log: (m: string) => void) {
  const [c] = await sql`SELECT id, video_id, body, image FROM comments WHERE id = ${commentId}`;
  const body = c.body as string;
  const image: string | null = c.image;
  if (await requestFromComment(c.id, log)) return;
  // tag the question's concept; one I haven't reached yet gets a short answer and is saved for its video
  const t = await tagsIn(body);
  const q = image && !t.clean ? "(an image, no text: what does it show, and how does it relate to the video?)"
    : (await questionText(t.clean, { commentId: c.id })) || body;
  const [v] = await sql`SELECT v.concept_id, v.title FROM videos v WHERE v.id = ${c.video_id}`;
  const above = (await recentTurns({ commentId: c.id })).slice(0, -1);
  const r = await route(q, v.concept_id, t, `Asked under the video "${v.title}".${above.length ? `\nThe thread it replies in (oldest first):\n${turnsText(above)}` : ""}`, image);
  await sql`UPDATE comments SET concept_id = ${r.conceptId} WHERE id = ${c.id}`;
  const first = await park(r, q, { commentId: c.id });
  await replyTo(c.id, t.mention, parkNote(r, first), t.draw);
  if (r.pulled) refill("pulled by #now").catch((e) => log(`refill failed: ${e}`));
}

export async function feedRoutes(app: FastifyInstance) {
  // The feed: unwatched videos first, then videos whose concept is due for review, with quiz cards mixed in.
  // Two moods (docs/decisions/002-quick-break.md):
  // - quick (default): a break, not a study session. Light things first (bites, reviews of what's due), then the
  //   shortest new videos; no quiz cards; videos I put aside for later stay out.
  // - study: everything, with the videos I put aside for later ("later" = the bookmark) at the front.
  app.get<{ Querystring: { limit?: string; mode?: string } }>("/api/feed", async (req) => {
    const limit = Math.min(Number(req.query.limit) || 30, 60);
    const quick = req.query.mode !== "study";
    const fresh = await sql`
      SELECT ${videoRow}, false AS revisit FROM videos v ${videoJoins}
      WHERE v.status = 'ready' AND v.type NOT IN ('review', 'bite', 'answer')
        AND NOT EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = v.id AND w.completed)
      ORDER BY v.ready_at, v.id LIMIT ${limit}`;
    // videos made because I asked for them go to the front until watched
    const answers = await sql`
      SELECT ${videoRow}, false AS revisit FROM videos v ${videoJoins}
      WHERE v.status = 'ready' AND v.type = 'answer'
        AND NOT EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = v.id AND w.completed)
      ORDER BY v.ready_at DESC LIMIT 5`;
    const due = await sql`
      SELECT DISTINCT ON (v.concept_id) ${videoRow}, true AS revisit FROM videos v
      JOIN review_schedule rs ON rs.concept_id = v.concept_id AND rs.due_at <= now() ${videoJoins}
      WHERE v.status = 'ready'
        -- a due concept comes back as its unwatched review if one is ready, else as the original again
        AND (
          (v.type = 'review' AND NOT EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = v.id AND w.completed))
          OR (v.type NOT IN ('review', 'bite', 'answer') AND EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = v.id AND w.completed)))
        AND NOT EXISTS (SELECT 1 FROM watch_events w JOIN videos v2 ON v2.id = w.video_id
                        WHERE v2.concept_id = v.concept_id AND v2.type <> 'bite' AND w.at > now() - interval '12 hours')
      ORDER BY v.concept_id, (v.type = 'review') DESC, v.id DESC LIMIT 10`;
    const bites = await sql`
      SELECT ${videoRow}, false AS revisit FROM videos v ${videoJoins}
      WHERE v.status = 'ready' AND v.type = 'bite'
        AND NOT EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = v.id AND w.completed)
      ORDER BY v.id LIMIT 12`;
    const quizzes = await sql`
      SELECT q.id, q.question, q.choices, q.concept_id, c.title AS concept, q.video_id
      FROM quiz_questions q JOIN concepts c ON c.id = q.concept_id
      WHERE q.source = 'feed'
        AND EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = q.video_id AND w.completed AND w.at < now() - interval '2 hours')
        AND NOT EXISTS (SELECT 1 FROM feed_answers a WHERE a.question_id = q.id AND a.answered_at > now() - interval '7 days')
      ORDER BY random() LIMIT 5`;

    // put aside for later: bookmarked and not watched to the end or commented on since
    const later = await sql`
      SELECT ${videoRow}, false AS revisit, true AS later FROM videos v ${videoJoins}
      WHERE v.status = 'ready' AND r.saved
        AND NOT EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = v.id AND w.completed AND w.at > r.updated_at + interval '1 minute')
        AND NOT EXISTS (SELECT 1 FROM comments cm WHERE cm.video_id = v.id AND cm.author = 'me' AND cm.created_at > r.updated_at)
      ORDER BY r.updated_at LIMIT 10`;
    const laterIds = new Set(later.map((v) => v.id));

    if (quick) {
      const notLater = (xs: readonly Record<string, any>[]) => xs.filter((v) => !laterIds.has(v.id));
      const light = notLater([...bites, ...due]).sort((a, b) => (a.duration_s ?? 99) - (b.duration_s ?? 99));
      const short = notLater([...fresh]).sort((a, b) => (a.duration_s ?? 999) - (b.duration_s ?? 999));
      // light, light, new, light, new, ... then whatever is left; videos I asked for come after the first one
      const out: Record<string, any>[] = [];
      let k = 0;
      while (light.length || short.length) {
        const pickLight = light.length && (!short.length || k < 2 || k % 2 === 0);
        out.push((pickLight ? light : short).shift()!);
        k++;
      }
      out.splice(Math.min(1, out.length), 0, ...notLater(answers));
      if (fresh.length < 5) kick("low-water");
      return { items: out.map(asVideo), freshCount: fresh.length };
    }

    const items: unknown[] = [];
    const main = [...fresh, ...due.filter((d) => !fresh.some((f) => f.id === d.id))].filter((v) => !laterIds.has(v.id));
    const videos: (typeof main)[number][] = [];
    main.forEach((v, i) => {
      videos.push(v);
      if ((i + 1) % BITE_EVERY === 0 && bites.length) videos.push(bites.shift()!);
    });
    videos.push(...bites);
    videos.unshift(...later, ...answers.filter((v) => !laterIds.has(v.id)));
    let sinceQuiz = 0;
    for (const v of videos) {
      items.push(asVideo(v));
      if (++sinceQuiz >= QUIZ_EVERY && quizzes.length) {
        const q = quizzes.shift()!;
        items.push({ kind: "quiz", ...q });
        sinceQuiz = 0;
      }
    }
    if (fresh.length < 5) kick("low-water"); // running low: generate more now
    return { items, freshCount: fresh.length };
  });

  app.get<{ Params: { id: string } }>("/api/videos/:id", async (req, reply) => {
    const [v] = await sql`SELECT ${videoRow} FROM videos v ${videoJoins} WHERE v.id = ${Number(req.params.id)} AND v.status = 'ready'`;
    if (!v) return reply.code(404).send({ error: "not found" });
    return asVideo(v);
  });

  app.post<{ Params: { id: string }; Body: { watchedMs: number; durationMs?: number; completed?: boolean } }>(
    "/api/videos/:id/watch",
    async (req, reply) => {
      const id = Number(req.params.id);
      const { watchedMs, durationMs } = req.body ?? {};
      if (!Number.isFinite(watchedMs) || (durationMs != null && !Number.isFinite(durationMs)))
        return reply.code(400).send({ error: "watchedMs and durationMs must be numbers" });
      // finished = actually played (not scrubbed) at least 90% of it; anything less comes back in the feed later
      const completed = !!req.body.completed && !!durationMs && watchedMs >= durationMs * 0.9;
      await sql`INSERT INTO watch_events (video_id, watched_ms, duration_ms, completed)
        VALUES (${id}, ${Math.round(watchedMs)}, ${durationMs ? Math.round(durationMs) : null}, ${completed})`;
      if (completed) {
        // finishing a review counts as a light review: the concept comes back later, mastery unchanged
        const [v] = await sql`SELECT concept_id, type FROM videos WHERE id = ${id}`;
        if (v?.type === "review") await review(v.concept_id, "reviewed");
        else if (v?.type === "bite") { /* bites don't schedule anything */ }
        // watched to the end without reacting: still worth one review in about a week
        else if (v) await sql`INSERT INTO review_schedule (concept_id, due_at, interval_d)
          VALUES (${v.concept_id}, now() + interval '7 days', 7) ON CONFLICT (concept_id) DO NOTHING`;
      }
      return { ok: true };
    },
  );

  // "Lost me here": a tap, not a comment. Saved with what the narration was saying at that moment, so the
  // understanding check and the next review know exactly which part didn't land (understanding.ts).
  app.post<{ Params: { id: string }; Body: { positionS: number; clientId?: string } }>("/api/videos/:id/lost", async (req, reply) => {
    const id = Number(req.params.id);
    const pos = Number(req.body?.positionS);
    if (!Number.isFinite(pos) || pos < 0) return reply.code(400).send({ error: "positionS must be a number" });
    const [v] = await sql`SELECT concept_id, file FROM videos WHERE id = ${id} AND status = 'ready'`;
    if (!v) return reply.code(404).send({ error: "not found" });
    const excerpt = narrationAt(String(v.file), pos);
    await sql`INSERT INTO lost_marks (video_id, concept_id, position_s, excerpt) VALUES (${id}, ${v.concept_id}, ${pos}, ${excerpt})`;
    return { ok: true };
  });

  app.post<{ Params: { id: string }; Body: { liked?: boolean; saved?: boolean } }>("/api/videos/:id/react", async (req, reply) => {
    const id = Number(req.params.id);
    const [v] = await sql`SELECT concept_id FROM videos WHERE id = ${id}`;
    if (!v) return reply.code(404).send({ error: "not found" });
    const [cur] = await sql`SELECT liked, saved FROM reactions WHERE video_id = ${id}`;
    const liked = req.body?.liked ?? cur?.liked ?? false;
    const saved = req.body?.saved ?? cur?.saved ?? false;
    await sql`INSERT INTO reactions (video_id, liked, saved) VALUES (${id}, ${liked}, ${saved})
      ON CONFLICT (video_id) DO UPDATE SET liked = EXCLUDED.liked, saved = EXCLUDED.saved, updated_at = now()`;
    if (liked || saved) await review(v.concept_id, liked && saved ? "both" : liked ? "liked" : "saved");
    return { liked, saved };
  });

  app.get<{ Params: { id: string } }>("/api/videos/:id/comments", async (req) => {
    const videoId = Number(req.params.id);
    viewing(threadKey.video(videoId));
    await sql`UPDATE notifications SET read_at = now() WHERE video_id = ${videoId} AND comment_id IS NOT NULL AND read_at IS NULL`;
    return sql`
      SELECT cm.id, cm.parent_id, cm.author, cm.body, cm.created_at, CASE WHEN cm.image IS NULL THEN NULL ELSE '/media/' || cm.image END AS image,
        CASE WHEN av.id IS NULL THEN NULL ELSE json_build_object('id', av.id, 'title', av.title, 'duration_s', av.duration_s,
          'thumb', '/media/videos/' || av.id || '/thumb.jpg') END AS answer_video,
        CASE WHEN cm.author = 'me' THEN NULL ELSE json_build_object('name', p.name, 'handle', p.handle, 'color', p.data->'visuals'->>'color',
          'avatar_url', '/media/avatars/' || p.id || '.png') END AS persona
      FROM comments cm LEFT JOIN personas p ON p.id = cm.author LEFT JOIN videos av ON av.id = cm.answer_video_id AND av.status = 'ready'
      WHERE cm.video_id = ${videoId} ORDER BY cm.id`;
  });

  // an image comes as base64 in the JSON body, so this route takes bodies up to 20 MB
  app.post<{ Params: { id: string }; Body: { body: string; parentId?: number; clientId?: string; image?: string } }>(
    "/api/videos/:id/comments", { bodyLimit: 20 * 1024 * 1024 },
    async (req, reply) => {
      const body = (req.body?.body ?? "").trim();
      const upload = req.body?.image || null;
      if (!body && !upload) return reply.code(400).send({ error: "empty" });
      const [c] = await sql`
        INSERT INTO comments (video_id, parent_id, author, body, client_id)
        VALUES (${Number(req.params.id)}, ${req.body.parentId ?? null}, 'me', ${body}, ${req.body.clientId ?? null})
        ON CONFLICT (client_id) DO UPDATE SET body = EXCLUDED.body
        RETURNING id, parent_id, author, body, created_at, image, (xmax = 0) AS inserted`;
      if (c.inserted && upload) {
        try {
          c.image = await saveImage(upload, `c-${c.id}`);
          await sql`UPDATE comments SET image = ${c.image} WHERE id = ${c.id}`;
        } catch (e) {
          await sql`DELETE FROM comments WHERE id = ${c.id}`;
          app.log.warn(e, "image upload unreadable");
          return reply.code(400).send({ error: "couldn't read that image" });
        }
      }
      if (c.image) c.image = `/media/${c.image}`;
      if (c.inserted) {
        // "#video" asks for the answer as a video; "@name" picks who answers
        answerComment(c.id, (m) => app.log.info(m)).catch((e) => app.log.error(e, "reply failed"));
      }
      return c;
    },
  );

  // everything I've watched, most recent first (each video once, at the last time I watched it)
  app.get<{ Querystring: { before?: string } }>("/api/history", async (req) => {
    const before = req.query.before ? new Date(req.query.before) : new Date(Date.now() + 60_000);
    const rows = await sql`
      SELECT ${videoRow}, false AS revisit, h.last_watched, h.finished FROM (
        SELECT video_id, max(at) AS last_watched, bool_or(completed) AS finished FROM watch_events GROUP BY video_id
      ) h JOIN videos v ON v.id = h.video_id ${videoJoins}
      WHERE v.status = 'ready' AND h.last_watched < ${before}
      ORDER BY h.last_watched DESC LIMIT 60`;
    return rows.map(asVideo);
  });

  // problems the phone hits that the server can't see (player errors, stalls), written to the log
  app.post<{ Body: { videoId?: number; event?: string; detail?: unknown } }>("/api/log", async (req) => {
    const { videoId, event, detail } = req.body ?? {};
    req.log.warn({ phone: { videoId: Number(videoId) || null, event: String(event ?? "").slice(0, 40), detail } }, "phone report");
    return { ok: true };
  });

  app.get("/api/notifications", async () => {
    const items = await sql`
      SELECT n.id, n.kind, n.title, n.body, n.video_id, n.comment_id, n.persona_id, n.created_at, n.read_at,
        p.id AS from_persona, p.data->'visuals'->>'color' AS color
      FROM notifications n LEFT JOIN comments cm ON cm.id = n.comment_id LEFT JOIN personas p ON p.id = coalesce(n.persona_id, cm.author)
      WHERE n.title <> 'dedupe'
      ORDER BY n.id DESC LIMIT 100`;
    return { items, unread: items.filter((i) => !i.read_at).length };
  });

  // marks the whole inbox read: notifications and unread direct messages
  app.post("/api/notifications/read-all", async () => {
    await sql`UPDATE notifications SET read_at = now() WHERE read_at IS NULL`;
    await sql`UPDATE messages SET read_at = now() WHERE author <> 'me' AND read_at IS NULL`;
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>("/api/notifications/:id/read", async (req) => {
    await sql`UPDATE notifications SET read_at = coalesce(read_at, now()) WHERE id = ${Number(req.params.id)}`;
    return { ok: true };
  });

  app.post<{ Params: { id: string }; Body: { chosen: number } }>("/api/quiz/:id/answer", async (req, reply) => {
    const [q] = await sql`SELECT id, answer, why, concept_id FROM quiz_questions WHERE id = ${Number(req.params.id)}`;
    if (!q) return reply.code(404).send({ error: "not found" });
    const chosen = req.body?.chosen;
    if (!Number.isInteger(chosen)) return reply.code(400).send({ error: "chosen must be an integer" });
    const correct = chosen === q.answer;
    await sql`INSERT INTO feed_answers (question_id, chosen, correct) VALUES (${q.id}, ${chosen}, ${correct})`;
    await review(q.concept_id, correct ? "quiz_right" : "quiz_wrong");
    return { correct, answer: q.answer, why: q.why };
  });

  app.get("/api/personas", async () =>
    (await sql`SELECT p.id, p.name, p.handle, p.style, p.data->>'tagline' AS tagline, p.data->'visuals'->>'color' AS color,
          (SELECT count(*)::int FROM videos v WHERE v.persona_id = p.id AND v.status = 'ready') AS videos
        FROM personas p ORDER BY CASE p.style WHEN 'review' THEN 1 WHEN 'bite' THEN 2 ELSE 0 END, p.name`)
      .map((p) => ({ ...p, avatar_url: avatarUrl(p.id), role: p.style === "review" ? "reviewer" : p.style === "bite" ? "bites" : "creator" })));

  app.get<{ Params: { id: string } }>("/api/personas/:id", async (req, reply) => {
    const [p] = await sql`SELECT id, name, handle, style, data FROM personas WHERE id = ${req.params.id}`;
    if (!p) return reply.code(404).send({ error: "not found" });
    const videos = await sql`
      SELECT ${videoRow},
        EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = v.id AND w.completed) AS watched,
        coalesce(m.level, 'untested') AS level
      FROM videos v ${videoJoins} LEFT JOIN mastery m ON m.concept_id = v.concept_id
      WHERE v.persona_id = ${p.id} AND v.status = 'ready' ORDER BY v.ready_at DESC`;
    const tracks = await sql`SELECT DISTINCT t.name FROM concepts c JOIN tracks t ON t.id = c.track_id WHERE c.persona_id = ${p.id}`;
    const [stats] = await sql`
      SELECT count(DISTINCT v.concept_id)::int AS topics,
        count(*) FILTER (WHERE EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = v.id AND w.completed))::int AS watched
      FROM videos v WHERE v.persona_id = ${p.id} AND v.status = 'ready'`;
    const [{ messages }] = await sql`SELECT count(*)::int AS messages FROM messages WHERE persona_id = ${p.id}`;
    return {
      id: p.id, name: p.name, handle: p.handle, style: p.style,
      tagline: p.data.tagline, color: p.data.visuals.color, avatar: p.data.visuals.avatar, avatar_url: avatarUrl(p.id),
      bio: p.data.bio ?? p.data.tagline, signature: p.data.signature ?? null,
      stats: { videos: videos.length, watched: stats.watched, topics: stats.topics, messages },
      topics: tracks.map((t) => t.name),
      videos: videos.map(asVideo),
    };
  });

  app.post<{ Body: { token: string } }>("/api/devices", async (req, reply) => {
    if (typeof req.body?.token !== "string" || !req.body.token) return reply.code(400).send({ error: "token required" });
    await sql`INSERT INTO devices (token) VALUES (${req.body.token}) ON CONFLICT (token) DO UPDATE SET last_seen = now()`;
    return { ok: true };
  });
}
