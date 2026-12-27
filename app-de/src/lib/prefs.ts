// Settings that live on the phone only (not the PC): sounds on/off; when the last warm-up was done (the tutor chat
// skips the warm-up if one was done in the last few hours).
import { File, Paths } from "expo-file-system";

type Prefs = { sounds: boolean; lastWarmup: number };
const file = new File(Paths.document, "prefs.json");
let prefs: Prefs = { sounds: true, lastWarmup: 0 };
try { if (file.exists) prefs = { ...prefs, ...JSON.parse(file.textSync()) }; } catch {}

export const getPref = <K extends keyof Prefs>(k: K) => prefs[k];
export function setPref<K extends keyof Prefs>(k: K, v: Prefs[K]) {
  prefs = { ...prefs, [k]: v };
  try { file.write(JSON.stringify(prefs)); } catch {}
}
