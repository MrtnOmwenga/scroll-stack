// Local copies of the course media (book tracks, pictures, generated dialogues), so audio and pictures work while the
// PC is off. The offline bundle lists the files its rounds use; they are downloaded to documents/media/<path> and
// listed in media.json. mediaUrl (api.ts) prefers a local copy whenever there is one, PC or no PC.
import { Directory, File, Paths } from "expo-file-system";
import { SERVER } from "./config";

const root = new Directory(Paths.document, "media");
const manifest = new File(Paths.document, "media.json");
let have: Set<string> | null = null;

const parts = (path: string) => path.split("/").filter((p) => p && p !== "..");
const fileFor = (path: string) => new File(root, ...parts(path));

function loaded() {
  if (!have) {
    try { have = new Set(manifest.exists ? (JSON.parse(manifest.textSync()) as string[]) : []); } catch { have = new Set(); }
  }
  return have;
}
const save = () => { try { manifest.write(JSON.stringify([...loaded()])); } catch {} };

/** file:// URI of the local copy, or null. Synchronous (a set lookup), so it's cheap at every render. */
export function localUri(path: string): string | null {
  return loaded().has(path) ? fileFor(path).uri : null;
}

/** Files of `list` without a local copy yet. */
export const missing = (list: { path: string }[]) => list.filter((m) => !loaded().has(m.path));

let running: Promise<void> | null = null;
/** Download what's missing, one file at a time (a few MB each on a phone link). Each lands as .part first and is
 *  renamed when complete, so a cut connection never leaves half a file that looks done. */
export function download(list: { path: string; size: number }[]): Promise<void> {
  if (running) return running;
  running = (async () => {
    for (const m of missing(list)) {
      const p = parts(m.path);
      if (!p.length) continue;
      try {
        const dir = new Directory(root, ...p.slice(0, -1));
        dir.create({ intermediates: true, idempotent: true });
        const part = new File(dir, p[p.length - 1] + ".part");
        if (part.exists) part.delete();
        await File.downloadFileAsync(`${SERVER}/de-media/${p.map(encodeURIComponent).join("/")}`, part, { idempotent: true });
        const dest = fileFor(m.path);
        if (dest.exists) dest.delete();
        part.move(dest);
        loaded().add(m.path);
        save();
      } catch {
        break; // the PC went away (or no space): try again at the next sync
      }
    }
  })().finally(() => { running = null; });
  return running;
}
