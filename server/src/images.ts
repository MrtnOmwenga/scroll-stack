// Images I attach to a comment, a direct message or an Ask anyone question. Stored under media/uploads/, shrunk so the long
// side is at most 1568 px (what Claude works at anyway; anything bigger only costs more tokens).
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { MEDIA } from "./paths.ts";

const run = promisify(execFile);
const DIR = join(MEDIA, "uploads");
const MAX_BYTES = 15 * 1024 * 1024;

/** Save a base64 image (any format ffmpeg reads) as a JPEG. Returns its path under media/, e.g. uploads/m-12.jpg. */
export async function saveImage(base64: string, name: string): Promise<string> {
  const raw = Buffer.from(base64.replace(/^data:[^,]*,/, ""), "base64");
  if (!raw.length || raw.length > MAX_BYTES) throw new Error(`image is ${raw.length} bytes; 15 MB at most`);
  mkdirSync(DIR, { recursive: true });
  const tmp = join(DIR, `${name}.upload`);
  const out = join(DIR, `${name}.jpg`);
  writeFileSync(tmp, raw);
  try {
    // ffmpeg fails on anything that isn't an image, which doubles as the format check
    await run("ffmpeg", ["-v", "error", "-y", "-i", tmp, "-frames:v", "1",
      "-vf", "scale='min(1568,iw)':'min(1568,ih)':force_original_aspect_ratio=decrease", "-q:v", "3", out]);
  } finally {
    rmSync(tmp, { force: true });
  }
  return `uploads/${name}.jpg`;
}

/** The image as a content block for a Claude message. */
export function imageBlock(path: string) {
  return { type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: readFileSync(join(MEDIA, path)).toString("base64") } };
}

/** A user turn: the image first (Claude reads images best before the question), then the text. */
export function withImage(text: string, image: string | null | undefined) {
  return image ? [imageBlock(image), { type: "text" as const, text }] : text;
}
