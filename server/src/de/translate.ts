// Hold to translate: a German sentence or short text from a card, in natural English (Haiku). Kept in
// DE_DATA/translations.json, so each text costs one call ever.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { HAIKU, json } from "../llm.ts";
import { DE_DATA } from "./content.ts";

const FILE = join(DE_DATA, "translations.json");
const Out = z.object({ en: z.string().describe("natural English translation, keeping blanks (___) as blanks") });
const load = (): Record<string, { de: string; en: string }> => {
  try { return existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {}; } catch { return {}; }
};

export async function translate(de: string): Promise<{ en: string }> {
  const key = createHash("sha1").update(de).digest("hex").slice(0, 16);
  const hit = load()[key];
  if (hit) return { en: hit.en };
  const r = await json({
    purpose: "de-translate",
    model: HAIKU,
    effort: "low",
    maxTokens: 1500,
    system: "Translate the German text into natural, plain English for an A2 learner. Keep names, keep ___ gaps as ___, keep line breaks. Only the translation.",
    schema: Out,
    messages: [{ role: "user", content: de }],
  });
  writeFileSync(FILE, JSON.stringify({ ...load(), [key]: { de, en: r.en } }, null, 1));
  return r;
}
