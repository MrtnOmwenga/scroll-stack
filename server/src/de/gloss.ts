// A word that isn't in the word list yet (tapped in the app): Haiku explains it in the sentence it came from, in the
// same shape as a word-list entry (German with der/die/das, English, note with plural or verb forms). Each answer is
// kept in DE_DATA/glosses.json, so a word costs one call ever, and the daily report lists them for the laptop, where
// they're added to wortschatz.md properly.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { HAIKU, json } from "../llm.ts";
import { DE_DATA } from "./content.ts";

const FILE = join(DE_DATA, "glosses.json");
export const Gloss = z.object({
  de: z.string().describe("dictionary form: nouns with der/die/das, verbs in the infinitive (separable with |, e.g. an|rufen)"),
  en: z.string().describe("short English meaning as used in this sentence"),
  note: z.string().describe("nouns: 'pl. die …'; irregular verbs: the forms that differ with ⚠️ and the participle; else a tip or empty"),
  form: z.string().describe("if the tapped word is an inflected form, one short line saying which form it is (e.g. 'er/sie/es form of zeigen'); else empty"),
});
export type Gloss = z.infer<typeof Gloss> & { word: string; at: string };

const load = (): Record<string, Gloss> => { try { return existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {}; } catch { return {}; } };

export function glosses() { return Object.values(load()); }

export async function gloss(word: string, sentence = ""): Promise<Gloss> {
  const key = word.toLowerCase();
  const hit = load()[key];
  if (hit) return hit;
  const g = await json({
    purpose: "de-gloss",
    model: HAIKU,
    effort: "low",
    maxTokens: 700,
    system: "You are a German dictionary for an A2 learner (English speaker). Give the dictionary entry for the tapped word, as used in the sentence. Be accurate and brief.",
    schema: Gloss,
    messages: [{ role: "user", content: `Tapped word: ${word}\nSentence: ${sentence || "(none)"}` }],
  });
  const out = { ...g, word, at: new Date().toISOString() };
  writeFileSync(FILE, JSON.stringify({ ...load(), [key]: out }, null, 1));
  return out;
}
