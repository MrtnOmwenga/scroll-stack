// Settings that live on the phone only (not the PC): sounds and vibration on/off; when the last warm-up was done (the
// tutor chat skips the warm-up if one was done in the last few hours); the listening speed; English hints under the
// German labels (they fade out after a few weeks: `firstUse`).
import { File, Paths } from "expo-file-system";

type Prefs = { sounds: boolean; haptics: boolean; lastWarmup: number; slow: boolean; english: "auto" | "on" | "off"; firstUse: number };
const file = new File(Paths.document, "prefs.json");
let prefs: Prefs = { sounds: true, haptics: true, lastWarmup: 0, slow: false, english: "auto", firstUse: 0 };
try { if (file.exists) prefs = { ...prefs, ...JSON.parse(file.textSync()) }; } catch {}

export const getPref = <K extends keyof Prefs>(k: K) => prefs[k];
export function setPref<K extends keyof Prefs>(k: K, v: Prefs[K]) {
  prefs = { ...prefs, [k]: v };
  try { file.write(JSON.stringify(prefs)); } catch {}
}
if (!prefs.firstUse) setPref("firstUse", Date.now());

/** The English hint under a German label: shown for the first 3 weeks ("auto"), then only the German (design review:
 *  German labels, English as a hint that fades). */
export const ENGLISH_DAYS = 21;
export function en(hint?: string): string | undefined {
  if (!hint || prefs.english === "off") return undefined;
  if (prefs.english === "on") return hint;
  return Date.now() - prefs.firstUse < ENGLISH_DAYS * 86400_000 ? hint : undefined;
}
