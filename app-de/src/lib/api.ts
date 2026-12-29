// Talking to the PC (server/src/de/routes.ts). Answers and finished rounds go through the outbox, so they are never
// lost when the phone is offline; everything else needs the PC and throws when it can't be reached. Every call has a
// time limit (net.ts): when the PC is off, home and next fall back to the offline bundle (bundle.ts) after ~4 s.
import { SERVER } from "./config";
import { localUri } from "./media";
import { PING_MS, setPcDown, timedFetch } from "./net";
import { queue } from "./offline";
import type { Chip, FragReply, Gloss, Home, MapData, Mode, Msg, Round, Settings, Thread, Topic, TopicPart, TopicSummary, Verdict, Word } from "./types";

/** The PC answered, with an error (as opposed to not answering at all). */
export class PcError extends Error {}

async function call<T>(path: string, body?: unknown, ms = 30_000): Promise<T> {
  let r: Response;
  try {
    r = await timedFetch(SERVER + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }, ms);
  } catch (e) {
    setPcDown(true);
    throw e;
  }
  setPcDown(false);
  if (!r.ok) {
    let msg = `${r.status}`;
    try { msg = ((await r.json()) as { error?: string }).error ?? msg; } catch {}
    throw new PcError(msg);
  }
  return r.json();
}

/** POST that waits in the outbox when the PC can't be reached. */
async function send(path: string, body: unknown): Promise<void> {
  try {
    const r = await timedFetch(SERVER + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, 6000);
    if (r.status >= 500) queue(path, body);
  } catch {
    queue(path, body); // a timeout may still have arrived: the client id makes the resend harmless
  }
}

/** A unique id per answer / finished round, so the server never counts a resent one twice. */
export const clientId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** A downloaded copy when there is one (offline bundle), else the PC. */
export const mediaUrl = (path: string) => (path.startsWith("http") ? path : localUri(path) ?? `${SERVER}/de-media/${path}`);

export type AnswerBody = {
  cardId: string; roundId: string; kind: string; concept?: string; correct: boolean; given?: string;
  prompt: string; correctAnswer: string; mistakeId?: number; pool?: boolean;
};

export const api = {
  home: () => call<Home>("/api/de/home", undefined, PING_MS + 2000),
  next: (mode: Mode = "normal", size?: number) => call<Round>(`/api/de/next?mode=${mode}${size ? `&size=${size}` : ""}`, undefined, 10_000),
  answer: (a: AnswerBody) => send("/api/de/answer", { ...a, clientId: clientId(), at: new Date().toISOString() }),
  roundDone: (roundId: string, kind: string) => send("/api/de/round-done", { roundId, kind, clientId: clientId() }),
  check: (prompt: string, answer: string[], given: string, scope?: string) => call<Verdict>("/api/de/check", { prompt, answer, given, scope }),
  words: () => call<Word[]>("/api/de/words"),
  lookup: (word: string, sentence?: string) => send("/api/de/lookup", { word, sentence }),
  /** a word not in the list: its meaning in this sentence (the tutor, kept on the PC after the first time) */
  gloss: (word: string, sentence: string) => call<Gloss>("/api/de/gloss", { word, sentence }),
  translate: (text: string) => call<{ en: string }>("/api/de/translate", { text }),
  say: (text: string, voice: "F" | "M" = "F") => call<{ url: string; words?: { w: string; s: number; e: number }[] }>("/api/de/say", { text, voice }),
  /** ask the tutor; main = the one continuous chat; context = what's on screen (the exercise, his answers, the marks) */
  frag: (b: { threadId?: number; main?: boolean; cardId?: string; body?: string; chip?: Chip; clientId: string; context?: string; cards?: boolean }) =>
    call<FragReply>("/api/de/frag", b, 90_000),
  /** the tutor chat's last messages */
  main: () => call<{ threadId: number; messages: Msg[] }>("/api/de/main", undefined, 8000),
  threads: () => call<Thread[]>("/api/de/threads"),
  thread: (id: number) => call<Msg[]>(`/api/de/threads/${id}`),
  map: () => call<MapData>("/api/de/map"),
  /** Lesen & Hören: the topics, one topic, a new one (his request, or the tutor picks: ~40 s to write), another set */
  topics: () => call<TopicSummary[]>("/api/de/topics", undefined, 10_000),
  topic: (id: string) => call<Topic>(`/api/de/topics/${id}`, undefined, 10_000),
  newTopic: (b: { request?: string; pick?: boolean }) => call<Topic>("/api/de/topics", b, 150_000),
  topicMore: (id: string) => call<Topic>(`/api/de/topics/${id}/more`, {}, 150_000),
  topicDone: (id: string, set: number, part: TopicPart) => send(`/api/de/topics/${id}/done`, { set, part }),
  settings: () => call<Settings>("/api/de/settings"),
  saveSettings: (s: Partial<Settings>) => call<Settings>("/api/de/settings", s),
  /** the offline bundle (bundle.ts); a few hundred KB, so a longer limit */
  bundle: <T,>() => call<T>("/api/de/bundle", undefined, 60_000),
  phoneKey: () => call<{ key: string }>("/api/de/phone-key", undefined, 10_000),
  /** what a direct check from the phone cost (goes through the outbox, for the monthly budget on the PC) */
  phoneUsage: (model: string, usage: { input_tokens: number; output_tokens: number }) =>
    send("/api/de/phone-usage", { model, usage, clientId: clientId() }),
};
