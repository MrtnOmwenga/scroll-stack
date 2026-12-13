// A small JPEG from the hook scene, for the creator page grid.
import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export async function makeThumb(videoPath: string, atS = 1.5) {
  const out = join(dirname(videoPath), "thumb.jpg");
  await run("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(atS), "-i", videoPath, "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "4", out]);
  return out;
}
