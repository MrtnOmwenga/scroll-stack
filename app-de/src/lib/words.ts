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

const ENDINGS = ["est", "et", "en", "er", "es", "em", "st", "n", "e", "s", "t"];
const SEPARABLE = ["zurück", "zusammen", "weiter", "wieder", "mit", "ein", "aus", "auf", "ab", "an", "vor", "zu", "nach", "weg", "fern", "her", "hin"];

/** Possible dictionary forms of an inflected word: zeigt → zeigen, fährt → fahren, liest → lesen,
 *  angerufen → anrufen, gemacht → machen, Röcke → rock. Tried in order; the first one in the list wins. */
function candidates(t: string): string[] {
  const out = [t];
  const stems = [t, ...ENDINGS.filter((e) => t.length > e.length + 2 && t.endsWith(e)).map((e) => t.slice(0, -e.length))];
  // participles: (prefix)ge…t / (prefix)ge…en → (prefix)…
  const pre = SEPARABLE.find((p) => t.startsWith(p + "ge")) ?? "";
  if (t.startsWith(pre + "ge") && t.length > pre.length + 4) {
    const rest = t.slice(pre.length + 2);
    stems.push(pre + rest.replace(/(en|t)$/, ""));
  }
  for (const st of stems) {
    const unUmlaut = st.replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ie/g, "e");
    for (const s of new Set([st, unUmlaut, st.replace(/i/g, "e")])) out.push(s, s + "en", s + "n", s + "e");
  }
  return out;
}

export function lookup(token: string): Word[] {
  const t = token.toLowerCase().replace(/[^a-zäöüß-]/g, "");
  if (!t) return [];
  for (const c of candidates(t)) {
    const hit = index.get(c);
    if (hit) return hit;
  }
  return [];
}

/** The picture of a word-list entry ("der Mantel", "Mantel"), if it has one. */
export function picFor(de: string): string | undefined {
  const key = de.toLowerCase().replace(/^(der|die|das)\s+/, "").replace(/^sich\s+/, "").replace(/\|/g, "").replace(/[!?.,]+$/, "").trim();
  return (index.get(key) ?? lookup(key)).find((w) => w.pic)?.pic;
}

/** Pictures of the words in a sentence (for the answer side of a card): up to `max`, each once. */
export function picsIn(sentence: string, max = 3): { word: Word; pic: string }[] {
  const out: { word: Word; pic: string }[] = [];
  for (const tok of sentence.split(/[^A-Za-zÄÖÜäöüß-]+/)) {
    if (tok.length < 3) continue;
    const w = lookup(tok).find((x) => x.pic);
    if (w && !out.some((o) => o.word === w)) out.push({ word: w, pic: w.pic! });
    if (out.length >= max) break;
  }
  return out;
}
