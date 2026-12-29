// The shapes the server sends (server/src/de/content.ts and next.ts). Every card carries its own answer and a
// one-line explanation, so the phone checks closed cards itself.
type Base = { id: string; concept?: string; explain?: string; en?: string; image?: string; imageAlt?: string };
export type Ask = { q: string; options: string[]; answer: number };
export type Line = { speaker: string; text: string; voice?: "F" | "M" };

export type Card = Base & (
  | { type: "clip"; audio?: string; start?: number; end?: number; lines?: Line[]; text: string; ask?: Ask; segs?: [number, number, string][] }
  | { type: "mcq"; q: string; options: string[]; answer: number; audio?: string }
  | { type: "gap"; text: string; hint?: string; answer: string[] }
  | { type: "tiles"; prompt: string; tiles: string[]; answer: string[][] }
  | { type: "match"; prompt: string; pairs: [string, string][] }
  | { type: "type"; prompt: string; answer: string[]; scope?: string; long?: boolean; questions?: string[] }
  | { type: "pattern"; title: string; examples: string[]; guess?: Ask; rule: string; table?: string[][] }
  | { type: "read"; title?: string; text: string; ask?: Ask }
  | { type: "words"; sentence: string; audio?: string; words: { de: string; en: string; note?: string }[] }
  | { type: "info"; title: string; body: string }
);

export type Scene = { title: string; text?: string; en?: string; image?: string; imageAlt?: string; audio?: string; start?: number; end?: number; lines?: Line[] };
export type Gloss = { de: string; en: string; note: string; form: string };

export type Kind = "new" | "review" | "mistake" | "practice" | "redo";
export type Served = Card & { meta: { kind: Kind; mistakeId?: number; pool?: boolean; chat?: boolean } }; // chat: practice the tutor wrote in the chat

/** Where a new round sits in its book section (step n of m) and what it asks of you. */
export type StepInfo = { label: string; title: string; no: number; of: number; lesson: number; section: string;
  sectionTitle: string; minutes: number; cards: number; goals: string[]; roundId: string;
  /** missing in old offline bundles */
  lessonTitle?: string; pages?: number[] };

export type Round = {
  id: string;
  kind: "new" | "review" | "practice" | "done";
  title: string;
  unit?: string;
  scene?: Scene;
  cards: Served[];
  step?: StepInfo;
  minutes?: number;
  /** served from the offline bundle (the PC was off) */
  offline?: boolean;
  status: { newToday: number; reviewToday: number; newAccuracy: number | null; due: number; reason: string;
    position: { unit: string | null; title: string | null; done: number; total: number } };
};

export type Word = { de: string; en: string; note: string; lesson: string; gender: "der" | "die" | "das" | null; key: string; pic?: string };

export type Verdict = { correct: boolean; corrected: string; feedback: string;
  /** a nudge for a second try, without the answer (server checks only) */
  hint?: string;
  /** the German for each <English> placeholder he wrote */
  words?: { en: string; de: string; note?: string }[] };

export type Msg = { id: number; author: "me" | "tutor"; body: string; for_laptop: boolean; created_at: string };
export type Thread = { id: number; card_id: string | null; concept: string | null; created_at: string; last: string | null; last_at: string | null };
export type FragReply = { threadId: number; reply: string; cards: Card[] };
export type Chip = "anders" | "warum" | "schwer" | "mehr" | "laptop" | "hae";

export type SectionState = { id: string; title: string; done: number; total: number; state: "done" | "now" | "open" | "todo" };
export type Syllabus = {
  level: string; percent: number; sectionsDone: number; sections: number;
  here: { lesson: number; section: string } | null;
  lessons: { lesson: number; title: string; emoji: string; page?: number; state: "done" | "now" | "todo"; sections: SectionState[] }[];
};
export type Home = {
  recommend: "new" | "review"; reason: string;
  next: StepInfo | null; after: StepInfo | null;
  reviews: { due: number; minutes: number };
  mistakes: { prompt: string; given: string; correct: string }[];
  week: { days: number; answers: number; accuracy: number | null };
  syllabus: Syllabus | null;
  sectionMinutes: number;
};
export type Mode = "normal" | "review" | "more" | "new";

export type MapData = {
  syllabus: Syllabus | null;
  units: { unit: string; title: string; lesson: number; rounds: number; done: number }[];
  concepts: { concept: string; dueAt: string; step: number; reps: number; lapses: number; openMistakes: number }[];
};
export type Settings = { reviewOnly: boolean; newShare: number };

/** Cards that are answered right or wrong (the others just have "Weiter"). */
export function isGraded(c: Card) {
  if (c.type === "info" || c.type === "words") return false;
  if (c.type === "pattern") return !!c.guess;
  if (c.type === "clip" || c.type === "read") return !!c.ask;
  return true;
}

/** What a card asked and its answer, one line each (sent with every answer for the mistake log). */
export function cardLines(c: Card): { prompt: string; correct: string } {
  switch (c.type) {
    case "mcq": return { prompt: c.q, correct: c.options[c.answer] ?? "" };
    case "gap": return { prompt: c.text, correct: c.answer[0] };
    case "tiles": return { prompt: c.prompt, correct: c.answer[0].join(" ") };
    case "type": return { prompt: c.prompt, correct: c.answer[0] };
    case "match": return { prompt: c.prompt, correct: c.pairs.map((p) => p.join(" = ")).join(", ") };
    case "pattern": return { prompt: c.guess?.q ?? c.title, correct: c.guess ? c.guess.options[c.guess.answer] ?? "" : c.rule };
    case "clip": case "read": return { prompt: c.ask?.q ?? c.text.slice(0, 200), correct: c.ask ? c.ask.options[c.ask.answer] ?? "" : "" };
    case "words": return { prompt: c.sentence, correct: "" };
    case "info": return { prompt: c.title, correct: "" };
  }
}

/** The same normalising as the server: case, ae/oe/ue/ss, punctuation and spaces don't count. */
export const normalise = (s: string) =>
  s.toLowerCase().replace(/ae/g, "ä").replace(/oe/g, "ö").replace(/ue/g, "ü").replace(/ss/g, "ß")
    .replace(/[.,!?;:"'„“]/g, "").replace(/\s+/g, " ").trim();

// --- Lesen & Hören: topics (server/src/de/topics.ts) ---
export type TopicPart = "scene" | "story" | "translate" | "talk";
export type TopicSet = {
  story: { title: string; text: string; en: string; questions: { q: string; options: string[]; answer: number }[] };
  translate: { intro: string; items: { en: string; answer: string; hint: string }[] };
  talk: { role: string; roleEn: string; goal: string; opener: string };
};
export type Topic = {
  id: string; title: string; emoji: string; placeEn: string; createdAt: string;
  scene: { text: string; en: string; words: { de: string; en: string; note: string }[] };
  sets: TopicSet[];
  progress: { lastAt: string | null; sets: Record<TopicPart, boolean>[] };
  picked?: "revisit" | "new";
};
export type TopicSummary = { id: string; title: string; emoji: string; placeEn: string; createdAt: string; lastAt: string | null;
  sets: number; current: number; done: Record<TopicPart, boolean> };
