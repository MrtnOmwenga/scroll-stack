// The word list for tap-to-look-up: parsed from DE_DATA/tutor/wortschatz.md, a copy of the laptop's list (the same
// file the Anki deck is built from). Every 3-column table row is one entry: German | English | Note.
// The phone downloads the whole list once (it's small) and looks words up offline; taps are logged for the report.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { DE_DATA } from "./content.ts";

export type Word = { de: string; en: string; note: string; lesson: string; gender: "der" | "die" | "das" | null; key: string;
  /** a picture for concrete words: an emoji (drawn by the phone, works offline) or a media path (img/w/rock.webp) */
  pic?: string };

// content/pictures.yaml: { pictures: { "der Mantel": "🧥", "der Rock": "img/w/rock.webp" } }, keyed by the German column
// (or its lookup key). Only words a picture shows clearly; abstract words get none.
const PICS = join(DE_DATA, "content", "pictures.yaml");
function pictures(): Map<string, string> {
  if (!existsSync(PICS)) return new Map();
  const raw = (parse(readFileSync(PICS, "utf8")) as { pictures?: Record<string, string> } | null)?.pictures ?? {};
  return new Map(Object.entries(raw).map(([k, v]) => [keyOf(k), v]));
}

const FILE = join(DE_DATA, "tutor", "wortschatz.md");
let cache: { mtime: number; words: Word[] } | null = null;

const plain = (s: string) => s.replace(/\*\*|\*|`/g, "").replace(/\\\|/g, "|").trim();

/** Lookup key: lower case, no article, no "sich", separable bar removed (an|rufen → anrufen). */
export const keyOf = (de: string) =>
  de.toLowerCase().replace(/^(der|die|das)\s+/, "").replace(/^sich\s+/, "").replace(/\|/g, "").replace(/[!?.,]+$/, "").trim();

export function words(): Word[] {
  if (!existsSync(FILE)) return [];
  const mtime = statSync(FILE).mtimeMs;
  const pmtime = existsSync(PICS) ? statSync(PICS).mtimeMs : 0;
  if (cache && cache.mtime === mtime + pmtime) return cache.words;
  const pics = pictures();
  let lesson = "";
  const out: Word[] = [];
  for (const line of readFileSync(FILE, "utf8").split("\n")) {
    const h = line.match(/^##\s+(.*)/);
    if (h) { lesson = h[1].trim(); continue; }
    if (!line.startsWith("|")) continue;
    // split on | but not on \| (the separable-verb bar is written an\|rufen)
    const cells = line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map(plain);
    if (cells.length !== 3 || /^-+$/.test(cells[0]) || cells[0] === "German" || cells[0] === "Question") continue;
    const [de, en, note] = cells;
    const g = de.match(/^(der|die|das)\s/);
    const key = keyOf(de);
    const pic = pics.get(key);
    out.push({ de, en, note, lesson, gender: g ? (g[1] as Word["gender"]) : null, key, ...(pic ? { pic } : {}) });
  }
  cache = { mtime: mtime + pmtime, words: out };
  return out;
}
