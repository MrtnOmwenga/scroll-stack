import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
export const MEDIA = join(ROOT, "media");
export const CURRICULUM = join(ROOT, "curriculum");
