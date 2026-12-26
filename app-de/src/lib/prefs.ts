// Settings that live on the phone only (not the PC): sounds on/off.
import { File, Paths } from "expo-file-system";

type Prefs = { sounds: boolean };
const file = new File(Paths.document, "prefs.json");
let prefs: Prefs = { sounds: true };
try { if (file.exists) prefs = { ...prefs, ...JSON.parse(file.textSync()) }; } catch {}

export const getPref = <K extends keyof Prefs>(k: K) => prefs[k];
export function setPref<K extends keyof Prefs>(k: K, v: Prefs[K]) {
  prefs = { ...prefs, [k]: v };
  try { file.write(JSON.stringify(prefs)); } catch {}
}
