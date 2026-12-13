import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
export const MEDIA = join(ROOT, "media");
export const CURRICULUM = join(ROOT, "curriculum");

/** Media as served by this server: the headless renderer fetches narration and music from here. */
export const mediaBase = () => `http://127.0.0.1:${process.env.PORT ?? 8787}/media`;
