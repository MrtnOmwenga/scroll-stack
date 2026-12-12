// In-app notifications + Expo push to the phone.
import { sql } from "./db/index.ts";

export async function notify(n: { kind: string; title: string; body?: string; videoId?: number; commentId?: number }) {
  const [row] = await sql`INSERT INTO notifications (kind, title, body, video_id, comment_id)
    VALUES (${n.kind}, ${n.title}, ${n.body ?? null}, ${n.videoId ?? null}, ${n.commentId ?? null}) RETURNING id`;
  const tokens = await sql`SELECT token FROM devices`;
  if (!tokens.length) return row.id;
  try {
    const r = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(
        tokens.map((t) => ({
          to: t.token,
          title: n.title,
          body: n.body ?? "",
          sound: "default",
          data: { notificationId: row.id, videoId: n.videoId, commentId: n.commentId, kind: n.kind },
        })),
      ),
    });
    if (!r.ok) console.warn("push failed", r.status, await r.text());
  } catch (e) {
    console.warn("push failed", e);
  }
  return row.id;
}
