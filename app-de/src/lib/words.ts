// Tap-a-word: the whole word list (from wortschatz.md on the laptop) lives on the phone, so look-ups work offline.
// A tapped word is matched on its plain form, then its plural (from "pl. die Röcke" in the note), then with common
// endings taken off (Schönheitschirurgen → Schönheitschirurg, schlanker → schlank).
import { api } from "./api";
import { saveWords, savedWords } from "./offline";
import type { Word } from "./types";

let index = new Map<string, Word[]>();

const add = (key: string, w: Word) => {
  if (!key) return;
  const list = index.get(key);
  if (!list) index.set(key, [w]);
  else if (!list.includes(w)) list.push(w);
};

function build(words: Word[]) {
  index = new Map();
  for (const w of words) {
    add(w.key, w);
    const pl = /pl\.\s+die\s+([^\s·,()]+)/.exec(w.note);
    if (pl) add(pl[1].toLowerCase(), w);
  }
}

/** Load the saved list now, then refresh it from the PC in the background. */
export function loadWords() {
  build(savedWords());
  api.words().then((w) => { if (w.length) { saveWords(w); build(w); } }).catch(() => {});
}

const ENDINGS = ["en", "er", "es", "em", "n", "e", "s", "t", "st"];

export function lookup(token: string): Word[] {
  const t = token.toLowerCase().replace(/[^a-zäöüß-]/g, "");
  if (!t) return [];
  const hit = index.get(t);
  if (hit) return hit;
  for (const e of ENDINGS) {
    if (t.length > e.length + 2 && t.endsWith(e)) {
      const h = index.get(t.slice(0, -e.length));
      if (h) return h;
    }
  }
  return [];
}
