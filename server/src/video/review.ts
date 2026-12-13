// Reviews end to end: concepts coming due -> a reviewer -> script (Haiku) -> local voice (one GPU batch) -> render.
// A review is a normal row in videos: type 'review', persona = the reviewer, revisit_of = the video it reviews.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "../db/index.ts";
import { MEDIA, ROOT, mediaBase } from "../paths.ts";
import { type Recap, type Reviewer, reviewers, writeRecap } from "./recap.ts";
import { render } from "./render.ts";
import { type Mood, pickMusic } from "./music.ts";
import { makeThumb } from "./thumb.ts";

// what the closing card says above the question, per format
const ASK_HEADING: Record<Reviewer["format"], string> = {
  refute: "Why does it fail?",
  "new-angle": "Say it back",
  "what-if": "What if…",
  "fill-gap": "What's the missing step?",
  connect: "What do they share?",
  scenario: "What do you check first?",
  quickfire: "Last one's yours",
};
const FORMAT_MOOD: Record<Reviewer["format"], Mood> = {
  refute: "calm", "new-angle": "wonder", "what-if": "playful", "fill-gap": "calm", connect: "wonder", scenario: "calm", quickfire: "playful",
};
const VISUAL_KINDS = ["code", "array", "diagram", "compare", "fact"];

type Due = { conceptId: string; concept: string; sourceId: number; reviewerId: string };

// formats that re-explain or fill a hole, for concepts my comments showed I hadn't fully got
const GAP_FORMATS = ["new-angle", "fill-gap", "refute", "scenario"];

/** Concepts due within a day that have a watched video and no review yet in this scheduling cycle. */
export async function dueForReview(limit: number): Promise<Due[]> {
  const rows = await sql<{ concept_id: string; concept: string; source_id: number | null; past: string[] | null; understanding: string | null }[]>`
    SELECT rs.concept_id, c.title AS concept,
      (SELECT u.level FROM concept_understanding u WHERE u.concept_id = rs.concept_id) AS understanding,
      (SELECT v.id FROM videos v WHERE v.concept_id = rs.concept_id AND v.type NOT IN ('review', 'bite') AND v.status = 'ready'
         AND EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = v.id AND w.completed)
       ORDER BY v.id DESC LIMIT 1) AS source_id,
      (SELECT array_agg(v.persona_id ORDER BY v.created_at DESC) FROM videos v
       WHERE v.concept_id = rs.concept_id AND v.type = 'review') AS past
    FROM review_schedule rs JOIN concepts c ON c.id = rs.concept_id
    WHERE rs.due_at <= now() + interval '1 day'
      AND NOT EXISTS (
        SELECT 1 FROM videos v WHERE v.concept_id = rs.concept_id AND v.type = 'review'
          -- a failure is retried after 6 hours, not on every tick
          AND (v.status <> 'failed' OR v.created_at > now() - interval '6 hours')
          -- the schedule was last set at due_at - interval: one review per cycle
          AND v.created_at >= rs.due_at - make_interval(secs => rs.interval_d * 86400))
    ORDER BY rs.due_at`;
  const counts = new Map(
    (await sql`SELECT persona_id, count(*)::int AS n FROM videos WHERE type = 'review' GROUP BY persona_id`).map((r) => [r.persona_id, r.n]),
  );
  const R = reviewers();
  const ids = Object.keys(R);
  const out: Due[] = [];
  for (const r of rows) {
    if (!r.source_id) continue;
    // rotate: someone who hasn't reviewed this concept yet, else whoever did it longest ago; ties go to the least busy
    const past = r.past ?? [];
    const rank = (id: string) => (past.includes(id) ? past.indexOf(id) : Infinity);
    // confused or partial (from my comments): a reviewer whose format re-explains or fills the gap
    const pool = r.understanding && r.understanding !== "solid" ? ids.filter((id) => GAP_FORMATS.includes(R[id].format)) : ids;
    const reviewerId = [...(pool.length ? pool : ids)].sort((a, b) => rank(b) - rank(a) || (counts.get(a) ?? 0) - (counts.get(b) ?? 0))[0];
    counts.set(reviewerId, (counts.get(reviewerId) ?? 0) + 1);
    out.push({ conceptId: r.concept_id, concept: r.concept, sourceId: r.source_id, reviewerId });
    if (out.length >= limit) break;
  }
  return out;
}

export type VoiceJob = { text: string; out: string; tts: Reviewer["tts"] };
export type Voiced = { out: string; duration: number; words: { text: string; start: number; end: number }[]; error?: string };

/** Runs tts/local_voice.py once for the whole batch (it starts and stops the Orpheus server itself). */
export function localVoice(jobs: VoiceJob[], log: (m: string) => void): Promise<Map<string, Voiced>> {
  return new Promise((resolve, reject) => {
    const tts = join(ROOT, "tts");
    const p = spawn(join(tts, ".venv-chatter/bin/python"), ["local_voice.py"], {
      cwd: tts,
      env: { ...process.env, HSA_OVERRIDE_GFX_VERSION: "10.3.0" },
      stdio: ["pipe", "pipe", "pipe"],
    });
    const done = new Map<string, Voiced>();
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
        done.set(r.out, r);
        if (r.error) log(`[voice] failed for ${r.out}: ${r.error}`);
      }
    });
    p.stderr.on("data", (d) => (err = (err + d).slice(-2000)));
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve(done) : reject(new Error(`local_voice exited ${code}: ${err.slice(-500)}`))));
    p.stdin.end(JSON.stringify({ jobs }));
  });
}

const originalScenes = async (videoId: number) => {
  const [v] = await sql`SELECT script FROM videos WHERE id = ${videoId}`;
  return (v?.script?.scenes ?? []) as Record<string, any>[];
};

/** The review's main scene: the original's chosen visual (steps re-timed evenly), else heading + notes. */
function reviewScene(s: Recap, blank: Record<string, null>, orig: Record<string, any>[]) {
  const o = s.visual != null ? orig[s.visual] : null;
  if (o && VISUAL_KINDS.includes(o.kind) && o[o.kind]) {
    const viz = structuredClone(o[o.kind]);
    if (Array.isArray(viz.steps)) viz.steps = viz.steps.map((st: Record<string, unknown>) => ({ ...st, cue: "" }));
    return { ...blank, kind: o.kind, narration: s.body, heading: s.heading, lines: [], [o.kind]: viz };
  }
  return { ...blank, kind: "text", narration: s.body, heading: s.heading, lines: s.lines.slice(0, 3) };
}

/** Make reviews for up to `limit` due concepts. Returns how many became ready. */
export async function makeReviews(limit: number, log = console.log, reviewerFor?: (conceptId: string) => string | undefined): Promise<number> {
  const due = (await dueForReview(limit)).map((d) => ({ ...d, reviewerId: reviewerFor?.(d.conceptId) ?? d.reviewerId }));
  if (!due.length) return 0;
  const R = reviewers();
  log(`[reviews] ${due.length} due: ${due.map((d) => `${d.conceptId}→${d.reviewerId}`).join(", ")}`);

  const scripts = await Promise.all(
    due.map((d) => writeRecap(d.sourceId, d.reviewerId).catch((e) => (log(`[reviews] script for ${d.conceptId} failed: ${e}`), null))),
  );

  const made: { id: number; dir: string; d: Due; s: Recap }[] = [];
  const jobs: VoiceJob[] = [];
  for (const [i, d] of due.entries()) {
    const s = scripts[i];
    if (!s) continue;
    const r = R[d.reviewerId];
    const [v] = await sql`INSERT INTO videos (concept_id, persona_id, type, title, script, status, revisit_of)
      VALUES (${d.conceptId}, ${d.reviewerId}, 'review', ${`Review: ${d.concept}`},
        ${sql.json({ ...s, reviewer: d.reviewerId, format: r.format })}, 'draft', ${d.sourceId})
      RETURNING id`;
    const dir = join(MEDIA, "videos", String(v.id));
    mkdirSync(dir, { recursive: true });
    made.push({ id: v.id, dir, d, s });
    jobs.push({ text: s.body, out: join(dir, "scene-0.mp3"), tts: r.tts }, { text: s.ask, out: join(dir, "scene-1.mp3"), tts: r.tts });
  }
  if (!made.length) return 0;

  let voiced: Map<string, Voiced>;
  try {
    voiced = await localVoice(jobs, log);
  } catch (e) {
    for (const m of made) await sql`UPDATE videos SET status = 'failed', error = ${String(e)} WHERE id = ${m.id}`;
    throw e;
  }

  let ready = 0;
  for (const { id, dir, d, s } of made) {
    try {
      const a = [0, 1].map((k) => voiced.get(join(dir, `scene-${k}.mp3`)));
      if (a.some((x) => !x || x.error)) throw new Error("voice missing");
      const r = R[d.reviewerId];
      const blank = { code: null, array: null, diagram: null, compare: null, fact: null };
      const props = {
        script: {
          title: `Review: ${d.concept}`,
          takeaway: s.question,
          scenes: [
            reviewScene(s, blank, await originalScenes(d.sourceId)),
            { kind: "outro", narration: s.ask, heading: ASK_HEADING[r.format], lines: [], ...blank },
          ],
        },
        // captions skip beats like "..." (punctuation-only words)
        audio: a.map((x, k) => ({ src: `${mediaBase()}/videos/${id}/scene-${k}.mp3`, duration: x!.duration, words: x!.words.filter((w) => /[a-z0-9]/i.test(w.text)) })),
        music: (() => {
          const m = pickMusic("shared", FORMAT_MOOD[r.format], id);
          return m ? `${mediaBase()}/${m}` : null;
        })(),
        conceptTitle: d.concept,
        videoType: "review",
        persona: { id: d.reviewerId, name: r.name, handle: r.handle, color: r.visuals.color, style: "review", signature: r.signature },
      };
      writeFileSync(join(dir, "props.json"), JSON.stringify(props, null, 2));
      await sql`UPDATE videos SET status = 'rendering' WHERE id = ${id}`;
      const { durationS } = await render(props, join(dir, "video.mp4"));
      await makeThumb(join(dir, "video.mp4")).catch(() => {});
      await sql`UPDATE videos SET status = 'ready', file = ${`videos/${id}/video.mp4`}, duration_s = ${durationS}, ready_at = now() WHERE id = ${id}`;
      ready++;
      log(`[reviews] #${id} ${d.conceptId} by ${r.name}: ${durationS.toFixed(1)}s`);
    } catch (e) {
      await sql`UPDATE videos SET status = 'failed', error = ${String(e)} WHERE id = ${id}`;
      log(`[reviews] #${id} failed: ${e}`);
    }
  }
  return ready;
}
