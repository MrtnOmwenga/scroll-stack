// Who the videos are for. Every prompt that describes the viewer uses this text.
// Describe yourself in learner.txt at the repo root (git-ignored) to replace the default.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./paths.ts";

const FILE = join(ROOT, "learner.txt");
const DEFAULT = "A working software engineer who wants to understand the computer science behind the tools they use. Smart and busy, learns well from short videos, gets bored by lectures.";

export const LEARNER = (existsSync(FILE) && readFileSync(FILE, "utf8").trim()) || DEFAULT;
