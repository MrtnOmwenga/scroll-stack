import { SERVER } from "./config";
import { queue } from "./offline";
import type { Comment, Conversation, CreatorSummary, FeedItem, HistoryItem, Message, Notification, Profile, VideoItem } from "./types";

async function call<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(SERVER + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.json();
}

/** POST that waits in the outbox when the PC can't be reached; resolves null in that case. */
async function send<T>(path: string, body: unknown): Promise<T | null> {
  let r: Response;
  try {
    r = await fetch(SERVER + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    queue(path, body);
    return null;
  }
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.json();
}

export const mediaUrl = (path: string) => SERVER + path;

export const api = {
  /** a held-to-record voice note (base64 m4a) as text, for the input box */
  transcribe: (audio: string) => call<{ text: string }>("/api/transcribe", { audio }),
  /** a creator's reply read aloud: the mp3's path (made on first ask, then kept) */
  speak: (kind: "comment" | "message", id: number) => call<{ url: string }>("/api/speak", { kind, id }),
  serverVersion: () => call<{ commit: string; committedAt: string; startedAt: string }>("/api/version"),
  /** quick: a break (light things first, no quizzes); study: everything, with videos saved for later first */
  feed: (mode: "quick" | "study" = "quick") => call<{ items: FeedItem[]; freshCount: number }>(`/api/feed?mode=${mode}`),
  /** "lost me here" at this point of the video; waits in the outbox when offline */
  lost: (id: number, positionS: number) => send(`/api/videos/${id}/lost`, { positionS }),
  video: (id: number) => call<VideoItem>(`/api/videos/${id}`),
  history: (before?: string) => call<HistoryItem[]>(`/api/history${before ? `?before=${encodeURIComponent(before)}` : ""}`),
  watch: (id: number, watchedMs: number, durationMs: number, completed: boolean) =>
    send(`/api/videos/${id}/watch`, { watchedMs, durationMs, completed }),
  react: (id: number, r: { liked?: boolean; saved?: boolean }) => send<{ liked: boolean; saved: boolean }>(`/api/videos/${id}/react`, r),
  comments: (id: number) => call<Comment[]>(`/api/videos/${id}/comments`),
  /** `image`: base64 JPEG of an attached photo or screenshot */
  comment: (id: number, body: string, clientId: string, parentId?: number, image?: string) =>
    call<Comment>(`/api/videos/${id}/comments`, { body, clientId, parentId, image }),
  notifications: () => call<{ items: Notification[]; unread: number }>("/api/notifications"),
  read: (id: number) => call(`/api/notifications/${id}/read`, {}),
  readAll: () => call("/api/notifications/read-all", {}),
  answer: (id: number, chosen: number) => call<{ correct: boolean; answer: number; why: string }>(`/api/quiz/${id}/answer`, { chosen }),
  report: (videoId: number, event: string, detail: unknown) => call("/api/log", { videoId, event, detail }).catch(() => {}),
  device: (token: string) => call("/api/devices", { token }),
  personas: () => call<CreatorSummary[]>("/api/personas"),
  persona: (id: string) => call<Profile>(`/api/personas/${id}`),
  conversations: () => call<Conversation[]>("/api/messages"),
  messages: (persona: string) => call<Message[]>(`/api/messages/${persona}`),
  /** `image`: base64 JPEG of an attached photo or screenshot */
  message: (persona: string, body: string, clientId: string, image?: string) => call<Message>(`/api/messages/${persona}`, { body, clientId, image }),
};
