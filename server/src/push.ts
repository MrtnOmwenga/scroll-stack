// In-app notifications + push to the phone through Firebase Cloud Messaging (HTTP v1).
// The service account key lives in firebase-service-account.json at the repo root (git-ignored).
import { createSign } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "./db/index.ts";
import { ROOT } from "./paths.ts";
import { isViewing, threadKey } from "./presence.ts";

type ServiceAccount = { project_id: string; client_email: string; private_key: string; token_uri: string };
const KEY_FILE = join(ROOT, "firebase-service-account.json");
const account: ServiceAccount | null = existsSync(KEY_FILE) ? JSON.parse(readFileSync(KEY_FILE, "utf8")) : null;
if (!account) console.warn("push: firebase-service-account.json not found, phone notifications are off");

let cached: { token: string; expires: number } | null = null;

/** An OAuth access token for FCM, from a JWT signed with the service account key. */
async function accessToken() {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: account!.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: account!.token_uri,
    iat: now,
    exp: now + 3600,
  })}`;
  const sig = createSign("RSA-SHA256").update(unsigned).sign(account!.private_key, "base64url");
  const r = await fetch(account!.token_uri, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }),
  });
  if (!r.ok) throw new Error(`token exchange failed: ${r.status} ${await r.text()}`);
  const j = (await r.json()) as { access_token: string; expires_in: number };
  cached = { token: j.access_token, expires: Date.now() + j.expires_in * 1000 };
  return cached.token;
}

async function sendTo(token: string, title: string, body: string, data: Record<string, string>) {
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${account!.project_id}/messages:send`, {
    method: "POST",
    headers: { authorization: `Bearer ${await accessToken()}`, "content-type": "application/json" },
    body: JSON.stringify({
      message: {
        token,
        notification: { title, body },
        data,
        android: { priority: "high", notification: { channel_id: "default", sound: "default" } },
      },
    }),
  });
  if (r.ok) return;
  const text = await r.text();
  // the app was uninstalled or the token rotated: forget it
  if (r.status === 404 || text.includes("UNREGISTERED")) await sql`DELETE FROM devices WHERE token = ${token}`;
  else console.warn("push failed", r.status, text);
}

export async function notify(n: { kind: string; title: string; body?: string; videoId?: number; commentId?: number; personaId?: string; room?: boolean }) {
  // a reply landing in the comments sheet or chat that's open right now is already seen
  const key = n.room ? threadKey.room() : n.personaId ? threadKey.chat(n.personaId) : n.videoId && n.commentId ? threadKey.video(n.videoId) : null;
  const seen = key !== null && isViewing(key);
  const [row] = await sql`INSERT INTO notifications (kind, title, body, video_id, comment_id, persona_id, read_at)
    VALUES (${n.kind}, ${n.title}, ${n.body ?? null}, ${n.videoId ?? null}, ${n.commentId ?? null}, ${n.personaId ?? null},
      ${seen ? sql`now()` : null}) RETURNING id`;
  if (!account || seen) return row.id;
  const tokens = await sql`SELECT token FROM devices`;
  // FCM data values must be strings
  const data: Record<string, string> = { notificationId: String(row.id), kind: n.kind };
  if (n.videoId) data.videoId = String(n.videoId);
  if (n.commentId) data.commentId = String(n.commentId);
  if (n.personaId) data.personaId = n.personaId;
  if (n.room) data.personaId = "room"; // the app opens the "Ask anyone" room
  for (const t of tokens) {
    try {
      await sendTo(t.token, n.title, n.body ?? "", data);
    } catch (e) {
      console.warn("push failed", e);
    }
  }
  return row.id;
}
