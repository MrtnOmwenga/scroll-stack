// Voice in and out, all on this PC (no per-use cost):
// - POST /api/transcribe: a held-to-record voice note becomes text (whisper on the CPU). The text goes back into
//   the input box, not straight out, so jargon whisper got wrong can be fixed first.
// - POST /api/speak: a creator's reply read aloud by Kokoro on the CPU, in a voice picked to match theirs
//   (read_voice in personas.yaml). About 10 seconds for a 100-word reply. The GPU voices used for videos took
//   minutes for the same reply, so they're kept for videos. Made on first tap, then kept in media/speech/.
// - GET /api/version: which commit the server is running, shown in the app's settings.
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { FastifyInstance } from "fastify";
import { sql } from "../db/index.ts";
import { MEDIA, ROOT } from "../paths.ts";

const run = promisify(execFile);
const PY = join(ROOT, "tts/.venv-chatter/bin/python");
const KOKORO_PY = join(ROOT, "tts/.venv-kokoro/bin/python");

const git = (args: string[]) => {
  try {
    return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
};
// read once at start: the running code is what was checked out when the server started
const VERSION = { commit: git(["rev-parse", "--short", "HEAD"]), committedAt: git(["log", "-1", "--format=%cI"]), startedAt: new Date().toISOString() };

/** Words whisper should expect: creator names, tags, and the topics of recent videos. */
async function vocabulary() {
  const names = await sql`SELECT name FROM personas ORDER BY name`;
  const topics = await sql`SELECT DISTINCT c.title, max(v.id) AS last FROM videos v JOIN concepts c ON c.id = v.concept_id
    WHERE v.status = 'ready' GROUP BY c.title ORDER BY last DESC LIMIT 25`;
  return `Hashtag video, hashtag draw, hashtag later, hashtag now. ${names.map((n) => n.name).join(", ")}. ${topics.map((t) => t.title).join(", ")}.`;
}

/** Spoken tags into typed ones: "hashtag video" -> #video, "at Ines" -> @ines (creator names only). */
export async function spokenTags(text: string) {
  const names = (await sql`SELECT id, name FROM personas`).map((p) => [p.id as string, p.name as string]);
  let t = text.replace(/\bhash[\s-]?tag[\s,]+(video|draw|later|now)\b[.,]?/gi, (_, w: string) => `#${w.toLowerCase()}`);
  t = t.replace(/#\s+(video|draw|later|now)\b/gi, (_, w: string) => `#${w.toLowerCase()}`);
  for (const [id, name] of names) t = t.replace(new RegExp(`(^|[\\s,.])(?:at|@)\\s+${name}\\b[,]?`, "gi"), `$1@${id}`);
  return t;
}

/** Reply text as it should be heard: code blocks summarised, markdown and links dropped. */
export function speakable(body: string) {
  return body
    .replace(/```[\s\S]*?```/g, " (the code is in the message.) ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/^\s*#{1,6}\s+/gm, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/^\s*(\d+)[.)]\s+/gm, "$1: ")
    .replace(/[*_~]/g, "")
    .replace(/\p{Extended_Pictographic}\uFE0F?/gu, "") // emoji would be read out by name ("pushpin")
    .replace(/\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const inFlight = new Map<string, Promise<string>>();

// one reading at a time: Kokoro uses every core, and two at once would each take twice as long
let queue: Promise<unknown> = Promise.resolve();

async function readAloud(personaId: string, text: string, out: string) {
  const [p] = await sql`SELECT data FROM personas WHERE id = ${personaId}`;
  const voice = (p?.data?.read_voice as string | undefined) ?? "af_heart";
  const wav = out.replace(/\.mp3$/, ".wav");
  const job = queue.then(async () => {
    const child = execFile(KOKORO_PY, [join(ROOT, "tts/kokoro_tts.py")], { cwd: join(ROOT, "tts"), maxBuffer: 1 << 20 });
    child.stdin!.end(JSON.stringify({ text, out: wav, voice, speed: 1.1, align: false }));
    await new Promise<void>((ok, fail) => child.on("close", (code) => (code === 0 ? ok() : fail(new Error(`kokoro exited ${code}`)))));
    await run("ffmpeg", ["-loglevel", "error", "-y", "-i", wav, "-b:a", "96k", out]);
    rmSync(wav, { force: true });
  });
  queue = job.catch(() => {});
  return job;
}

export async function voiceRoutes(app: FastifyInstance) {
  app.get("/api/version", async () => VERSION);

  app.post<{ Body: { audio: string } }>("/api/transcribe", { bodyLimit: 30 * 1024 * 1024 }, async (req, reply) => {
    const audio = Buffer.from(req.body?.audio ?? "", "base64");
    if (audio.length < 1000) return reply.code(400).send({ error: "that recording was empty" });
    const dir = mkdtempSync(join(tmpdir(), "voicenote-"));
    try {
      const raw = join(dir, "note");
      const wav = join(dir, "note.wav");
      writeFileSync(raw, audio);
      await run("ffmpeg", ["-loglevel", "error", "-y", "-i", raw, "-ac", "1", "-ar", "16000", wav]);
      const t0 = Date.now();
      const { stdout } = await run(PY, [join(ROOT, "tts/transcribe.py"), wav, await vocabulary()], { cwd: join(ROOT, "tts"), maxBuffer: 1 << 20 });
      const text = await spokenTags((JSON.parse(stdout.trim().split("\n").at(-1)!) as { text: string }).text);
      app.log.info({ ms: Date.now() - t0, chars: text.length }, "voice note transcribed");
      if (!text) return reply.code(400).send({ error: "couldn't hear anything in that" });
      return { text };
    } catch (e) {
      app.log.error(e, "transcribe failed");
      return reply.code(500).send({ error: "couldn't turn that into text" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  app.post<{ Body: { kind: "comment" | "message"; id: number } }>("/api/speak", async (req, reply) => {
    const { kind, id } = req.body ?? ({} as never);
    if ((kind !== "comment" && kind !== "message") || !Number.isInteger(id)) return reply.code(400).send({ error: "bad request" });
    const rows = kind === "comment" ? await sql`SELECT author, body FROM comments WHERE id = ${id}` : await sql`SELECT author, body FROM messages WHERE id = ${id}`;
    const r = rows[0];
    if (!r || r.author === "me") return reply.code(404).send({ error: "no such reply" });
    const text = speakable(r.body);
    if (!text) return reply.code(400).send({ error: "nothing to read" });
    const name = `${kind}-${id}.mp3`;
    const out = join(MEDIA, "speech", name);
    if (!existsSync(out)) {
      if (!inFlight.has(out)) {
        const job = (async () => {
          mkdirSync(join(MEDIA, "speech"), { recursive: true });
          const t0 = Date.now();
          await readAloud(r.author, text, out);
          app.log.info({ kind, id, ms: Date.now() - t0, words: text.split(" ").length }, "reply read aloud");
          return out;
        })().finally(() => inFlight.delete(out));
        inFlight.set(out, job);
      }
      try {
        await inFlight.get(out);
      } catch (e) {
        app.log.error(e, "speak failed");
        return reply.code(500).send({ error: "couldn't read that aloud" });
      }
    }
    return { url: `/media/speech/${name}` };
  });
}
