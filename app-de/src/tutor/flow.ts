// How a round becomes exercises in the tutor chat. Like the laptop sessions (his feedback, 27 Dec): one exercise at a
// time with several items, not one question at a time. Short typed cards (gaps, translations) in a row become one
// exercise of up to 6 items, answered together and sent with one button. Every other card (a rule, a listening, a
// reading, multiple choice, tiles, a writing task) stays one card of its own.
import { en } from "../lib/prefs";
import { normalise, type Served } from "../lib/types";

export const MAX_ITEMS = 6;

/** A short typed card: one line to type, no picture of its own (a picture starts a new exercise). */
export const groupable = (c: Served) => c.type === "gap" || (c.type === "type" && !c.long && !c.questions?.length);

/** A writing task: long, or with questions to answer (the <English> placeholder flow). */
export const isWriting = (c: Served) => c.type === "type" && (!!c.long || !!c.questions?.length);

export function exercises(cards: Served[]): Served[][] {
  const out: Served[][] = [];
  for (const c of cards) {
    const last = out.at(-1);
    if (groupable(c) && last && groupable(last[0]) && last.length < MAX_ITEMS && !c.image) last.push(c);
    else out.push([c]);
  }
  return out;
}

/** The label at the top of a group ("Lücken · 4 Sätze"; sentence case, the English hint fades after a few weeks). */
export function groupLabel(cards: Served[], warmup: boolean) {
  const kind = cards.every((c) => c.type === "gap") ? ["Lücken", "fill the gaps"] : cards.every((c) => c.type === "type") ? ["Auf Deutsch", "in German"] : ["Aufgabe", "exercise"];
  const hint = en(kind[1]);
  return `${warmup ? "Warm-up · " : ""}${kind[0]}${hint ? ` (${hint})` : ""} · ${cards.length} ${cards.length === 1 ? "Satz" : "Sätze"}`;
}

/** A gap card's answer is right (the same normalising as everywhere: case, ae/oe/ue/ss, punctuation). */
export const gapRight = (c: Extract<Served, { type: "gap" }>, given: string) => c.answer.some((a) => normalise(a) === normalise(given));

/** The gap sentence with a word in it ("Er ist größer als ich."). */
export const fillGap = (text: string, word: string) => text.replace("___", word || "…");

/** <English> placeholders in a text. */
export const placeholders = (s: string) => [...s.matchAll(/<([^<>]+)>/g)].map((m) => m[1].trim()).filter(Boolean);

/** His answers can carry questions for the tutor in brackets ("mir <zeigen uses dative yes?>"): those aren't part of
 *  the answer (graded as part of it, a right "mir" came back wrong: his report, 27 Dec). A bracket is a question/note,
 *  not an <English> word he doesn't know, when it has a "?", has 4+ words, comes after the sentence's end (. ! ?), or
 *  sits in a gap (a gap is one word). Returns the answer without them, and the notes. */
export function splitNotes(given: string, gap = false): { answer: string; notes: string[] } {
  const notes: string[] = [];
  let answer = given.replace(/(^|[\s\S])\s*<([^<>]+)>/g, (all, before: string, inner: string) => {
    const t = inner.trim();
    const isNote = gap || t.includes("?") || t.split(/\s+/).length >= 4 || /[.!?]/.test(before);
    if (!isNote) return all;
    notes.push(t);
    return before;
  });
  // (round brackets) too: "verspricht (because I think it's from sprechen …)" (his answer, 28 Dec). A bracket is a
  // note when it has a "?", 4+ words, or sits in a gap; "(the) car"-style short brackets stay part of the answer
  answer = answer.replace(/\s*\(([^()]+)\)/g, (all, inner: string) => {
    const t = inner.trim();
    if (!(gap || t.includes("?") || t.split(/\s+/).length >= 4)) return all;
    notes.push(t);
    return " ";
  }).replace(/\s{2,}/g, " ").trim();
  // "gerettet??": unsure, not part of the word. In a gap any trailing ?; in a sentence only a doubled ?? (a real
  // question ends with one)
  const unsure = gap ? /\s*\?+$/ : /\s*\?{2,}$/;
  if (unsure.test(answer)) {
    answer = answer.replace(unsure, gap ? "" : "?").trim();
    notes.push("(not sure about this one)");
  }
  return { answer, notes };
}

/** The questions from his answers, as one message for the tutor ("2: …"). */
export const notesMessage = (list: { n: number; notes: string[] }[]) => {
  const l = list.filter((x) => x.notes.length);
  return l.length ? `My questions in the answers:\n${l.map((x) => `${x.n}: ${x.notes.join(" / ")}`).join("\n")}` : "";
};
