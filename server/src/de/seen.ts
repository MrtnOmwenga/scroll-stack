// Client ids of answers and finished rounds already stored, so a post the phone sends twice counts once. The phone's
// outbox resends anything it got no reply for (the PC went off mid-request, a 4 s timeout on a slow link), and answers
// made offline arrive in a batch later. Kept in DE_DATA/seen-ids.txt, one id a line (the last 20 000), instead of a DB
// column, so this needed no migration.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DE_DATA } from "./content.ts";

const FILE = join(DE_DATA, "seen-ids.txt");
const KEEP = 20_000;
let seen: Set<string> | null = null;

function load() {
  if (seen) return seen;
  const ids = existsSync(FILE) ? readFileSync(FILE, "utf8").split("\n").filter(Boolean) : [];
  if (ids.length > KEEP * 2) writeFileSync(FILE, ids.slice(-KEEP).join("\n") + "\n");
  seen = new Set(ids.slice(-KEEP * 2));
  return seen;
}

/** Claim a client id: true the first time, false for a repeat. Synchronous, so two copies arriving together can't
 *  both pass. Then `stored` once the post is saved (written to the file), or `release` if saving failed, so the
 *  phone's retry isn't swallowed. */
export function claim(id: string | undefined): boolean {
  if (!id) return true; // older app versions send none
  const s = load();
  if (s.has(id)) return false;
  s.add(id);
  return true;
}

export function stored(id: string | undefined) {
  if (id) try { appendFileSync(FILE, id.replace(/\s/g, "") + "\n"); } catch {}
}

export function release(id: string | undefined) {
  if (id) load().delete(id);
}
