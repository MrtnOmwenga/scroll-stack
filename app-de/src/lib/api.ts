// Talking to the PC (server/src/de/routes.ts). Answers and finished rounds go through the outbox, so they are never
// lost when the phone is offline; everything else needs the PC and throws when it can't be reached.
import { SERVER } from "./config";
import { queue } from "./offline";
import type { Chip, FragReply, Gloss, Home, MapData, Mode, Msg, Round, Settings, Thread, Verdict, Word } from "./types";

async function call<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(SERVER + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) {
    let msg = `${r.status}`;
    try { msg = ((await r.json()) as { error?: string }).error ?? msg; } catch {}
    throw new Error(msg);
  }
  return r.json();
}

/** POST that waits in the outbox when the PC can't be reached. */
async function send(path: string, body: unknown): Promise<void> {
  try {
    const r = await fetch(SERVER + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (r.status >= 500) queue(path, body);
  } catch {
    queue(path, body);
  }
}

export const mediaUrl = (path: string) => (path.startsWith("http") ? path : `${SERVER}/de-media/${path}`);

export type AnswerBody = {
  cardId: string; roundId: string; kind: string; concept?: string; correct: boolean; given?: string;
  prompt: string; correctAnswer: string; mistakeId?: number; pool?: boolean;
};

export const api = {
  home: () => call<Home>("/api/de/home"),
  next: (mode: Mode = "normal") => call<Round>(`/api/de/next?mode=${mode}`),
  answer: (a: AnswerBody) => send("/api/de/answer", a),
  roundDone: (roundId: string, kind: string) => send("/api/de/round-done", { roundId, kind }),
  check: (prompt: string, answer: string[], given: string, scope?: string) => call<Verdict>("/api/de/check", { prompt, answer, given, scope }),
  words: () => call<Word[]>("/api/de/words"),
  lookup: (word: string, sentence?: string) => send("/api/de/lookup", { word, sentence }),
  /** a word not in the list: its meaning in this sentence (the tutor, kept on the PC after the first time) */
  gloss: (word: string, sentence: string) => call<Gloss>("/api/de/gloss", { word, sentence }),
  translate: (text: string) => call<{ en: string }>("/api/de/translate", { text }),
  say: (text: string, voice: "F" | "M" = "F") => call<{ url: string }>("/api/de/say", { text, voice }),
  frag: (b: { threadId?: number; cardId?: string; body?: string; chip?: Chip; clientId: string }) => call<FragReply>("/api/de/frag", b),
  threads: () => call<Thread[]>("/api/de/threads"),
  thread: (id: number) => call<Msg[]>(`/api/de/threads/${id}`),
  map: () => call<MapData>("/api/de/map"),
  settings: () => call<Settings>("/api/de/settings"),
  saveSettings: (s: Partial<Settings>) => call<Settings>("/api/de/settings", s),
};
