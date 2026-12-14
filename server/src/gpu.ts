// The GPU (and the renderer) are shared by background work (reviews, bites) and videos you ask for. Two rules:
// - Priority: a job from a request goes before any waiting background job. Background work is handed over one
//   narration at a time, so a request waits for at most the narration in progress, never a whole batch.
// - Warm model: the voice process (tts/local_voice.py --serve) stays loaded for IDLE_MS after its last job, so
//   a follow-up request skips the model start-up. Then it exits and the GPU memory is free again.
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { join } from "node:path";
import { ROOT } from "./paths.ts";

export const PRIORITY = { background: 0, request: 10 } as const;

/** Runs one task at a time; the highest priority waiting task goes next, oldest first among equals. */
export class PriorityLock {
  private busy = false;
  private seq = 0;
  private waiting: { prio: number; seq: number; go: () => void }[] = [];

  async run<T>(prio: number, task: () => Promise<T>): Promise<T> {
    if (this.busy) await new Promise<void>((go) => this.waiting.push({ prio, seq: this.seq++, go }));
    this.busy = true;
    try {
      return await task();
    } finally {
      this.waiting.sort((a, b) => b.prio - a.prio || a.seq - b.seq);
      const next = this.waiting.shift();
      if (next) next.go(); // stays busy: handed straight to the next task
      else this.busy = false;
    }
  }

  get queued() {
    return this.waiting.length;
  }
}

export type TtsConfig = { provider: "orpheus"; voice: string; speed: number } | { provider: "chatterbox"; ref: string; speed: number };
export type VoiceJob = { text: string; out: string; tts: TtsConfig };
export type Voiced = { out: string; duration: number; words: { text: string; start: number; end: number }[]; error?: string };

const IDLE_MS = 10 * 60 * 1000;
const voiceLock = new PriorityLock();
let proc: ChildProcessWithoutNullStreams | null = null;
let pending: { out: string; resolve: (v: Voiced) => void; reject: (e: Error) => void } | null = null;
let idle: ReturnType<typeof setTimeout> | null = null;
let lastProvider: string | null = null;
let log: (m: string) => void = console.log;

function voiceProcess() {
  if (proc) return proc;
  const tts = join(ROOT, "tts");
  const p = spawn(join(tts, ".venv-chatter/bin/python"), ["local_voice.py", "--serve"], {
    cwd: tts,
    // the RX 6600 needs this to run ROCm; change it for a different AMD card
    env: { ...process.env, HSA_OVERRIDE_GFX_VERSION: "10.3.0" },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let buf = "";
  let err = "";
  p.stdout.on("data", (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      // a stray non-JSON line (a library printing to stdout) must not throw here: it would take the server down
      let r: Voiced;
      try {
        r = JSON.parse(line) as Voiced;
      } catch {
        log(`[voice] ignoring output: ${line.slice(0, 200)}`);
        continue;
      }
      if (pending && r.out === pending.out) {
        const job = pending;
        pending = null;
        job.resolve(r);
      }
    }
  });
  p.stderr.on("data", (d) => (err = (err + d).slice(-2000)));
  const dead = (why: string) => {
    if (proc === p) proc = null;
    lastProvider = null;
    if (pending) {
      const job = pending;
      pending = null;
      job.reject(new Error(`voice process ${why}: ${err.slice(-500)}`));
    }
  };
  p.on("error", (e) => dead(`failed to start (${e.message})`));
  p.on("close", (code) => dead(`exited ${code}`));
  proc = p;
  return p;
}

function voiceOne(job: VoiceJob): Promise<Voiced> {
  if (idle) clearTimeout(idle);
  return new Promise<Voiced>((resolve, reject) => {
    pending = { out: job.out, resolve, reject };
    lastProvider = job.tts.provider;
    voiceProcess().stdin.write(JSON.stringify(job) + "\n");
  }).finally(() => {
    // nothing else waiting: keep the model warm for a while, then let the process exit and free the GPU
    if (idle) clearTimeout(idle);
    idle = setTimeout(() => {
      if (voiceLock.queued === 0 && !pending && proc) proc.stdin.end();
    }, IDLE_MS);
  });
}

/** Narrate jobs on the local GPU. Results by output path; a failed job has `error` set. */
export async function localVoice(jobs: VoiceJob[], logger: (m: string) => void = console.log, prio: number = PRIORITY.background) {
  log = logger;
  // same voice model back to back where possible: switching between Orpheus and Chatterbox reloads the GPU
  const order = [...jobs].sort((a, b) => Number(b.tts.provider === lastProvider) - Number(a.tts.provider === lastProvider) || a.tts.provider.localeCompare(b.tts.provider));
  const done = new Map<string, Voiced>();
  for (const j of order) {
    try {
      done.set(j.out, await voiceLock.run(prio, () => voiceOne(j)));
    } catch (e) {
      done.set(j.out, { out: j.out, duration: 0, words: [], error: String(e) });
    }
    const r = done.get(j.out)!;
    if (r.error) log(`[voice] failed for ${j.out}: ${r.error}`);
  }
  return done;
}

/** Renders run one at a time too (they use every CPU core); a request's render goes first. */
export const renderLock = new PriorityLock();

/** Stop the voice process now (server shutdown). */
export function stopVoice() {
  proc?.stdin.end();
}
