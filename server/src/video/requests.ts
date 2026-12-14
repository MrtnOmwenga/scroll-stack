// Videos on request. Writing #video in a comment or a direct message asks for the answer as a short video,
// made by one of the reviewers (local voices, so the only cost is a Haiku script). "@ines" picks who makes it.
//   1. The request is stored, and the reviewer replies straight away that a video is on its way.
//   2. The script answers exactly what was asked, starting from the confusion, reusing a picture from the video
//      it was asked under when one fits.
//   3. It's voiced and rendered ahead of background work (gpu.ts), then that reply becomes the video,
//      it goes to the front of the feed, and a notification says it's ready.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { sql } from "../db/index.ts";
import { HAIKU, json, spentThisMonth, CAPS } from "../llm.ts";
import { notify } from "../push.ts";
import { MEDIA, mediaBase } from "../paths.ts";
import { PRIORITY, localVoice } from "../gpu.ts";
import { understandingBrief } from "../understanding.ts";
import { type Reviewer, reviewers } from "./recap.ts";
import { originalScenes, reviewScene } from "./review.ts";
import { render } from "./render.ts";
import { makeThumb } from "./thumb.ts";
import { pickMusic } from "./music.ts";

export const DAILY_LIMIT = 5;

// reviewers whose style suits explaining something again, and how each one answers
const EXPLAIN: Partial<Record<Reviewer["format"], string>> = {
  "fill-gap": "Walk through it step by step, in the order things actually happen, slowing down at the step they're missing.",
  "new-angle": "Explain it through one accurate everyday analogy they haven't heard, then map the analogy back to the real thing.",
  refute: "Name the likely wrong belief behind the question, show where it breaks, then give the right version cleanly.",
  scenario: "Ground it in one concrete, realistic work situation, then explain what's going on in it.",
};

const Pick = z.object({
  reviewer: z.string().describe("Id of the reviewer whose style best fits this question"),
  concept_id: z.string().describe("Id of the concept the question is mainly about, the closest one from the list"),
});

const Answer = z.object({
  title: z.string().describe("Feed title for the video, 60 characters max, says what it answers"),
  body: z.string().describe("The spoken explanation, everything before the final question"),
  ask: z.string().describe("A short spoken question that checks they've got it now, one sentence"),
  question: z.string().describe("That question for the screen, 14 words max"),
  visual: z.number().int().nullable().default(null).describe("Index of the source video's scene whose picture best supports your answer, or null"),
  heading: z.string().describe("On-screen heading, 6 words max"),
  lines: z.array(z.string()).describe("2-3 on-screen notes that follow the explanation, 7 words max each"),
  reply: z.string().describe("A one-line comment to post with the video, in your voice, 20 words max"),
});
type Answer = z.infer<typeof Answer>;

const SYSTEM = `You make a short video answering one viewer's question, in a personal app that teaches computer science
through short videos. They asked for a video because a written answer wouldn't land as well. You are one of the
app's reviewers: a character with your own voice and style (given below).

Rules:
- 90 to 140 words of narration (body + ask together), hard limit. Spoken English, short sentences, contractions.
- Give the complete answer. Your personality describes how you run reviews; in an answer, keep your voice and tone
  but drop those habits: never leave a step out for them to fill in, never set a puzzle or riddle, never hold back
  the key point. The only question is the short check at the end.
- Answer exactly what they asked. Start from their confusion, not from the basics they already have.
- If something was already explained to them (in the video or the replies below) and didn't land, explain it a
  different way; never repeat the same explanation.
- Every claim must be correct. If you're not certain of something, leave it out. Never invent incidents or numbers.
- Talk to the viewer directly. Write symbols as spoken ("O of n", not "O(n)"). No code read out character by character.
- "ask" is one short question that checks they've got it; don't answer it.
- "heading" and "lines" are on screen while the body plays: a short heading, then 2-3 notes in the order the body
  says them, 7 words max each. Notes, not sentences.
- "visual": if a source video's scenes are listed, pick one only if its picture shows what you're saying (it plays
  under your explanation unchanged); otherwise null.
- "reply" is the comment posted with the video: one line in your voice, no hashtags.`;

const personaNames = async () => sql<{ id: string; name: string }[]>`SELECT id, name FROM personas`;

/** Finds "#video" and an "@name" in a message. `clean` is the text without the tags. */
export function parseTags(body: string, people: { id: string; name: string }[]) {
  const wantsVideo = /(^|\s)#video\b/i.test(body);
  let mention: string | null = null;
  for (const m of body.matchAll(/(?:^|\s)@([a-z][\w-]*)/gi)) {
    const p = people.find((x) => x.id.toLowerCase() === m[1].toLowerCase() || x.name.toLowerCase() === m[1].toLowerCase());
    if (p) { mention = p.id; break; }
  }
  const clean = body.replace(/(^|\s)#video\b/gi, " ").replace(/(^|\s)@[a-z][\w-]*/gi, (s) => (people.some((p) => s.trim().slice(1).toLowerCase() === p.name.toLowerCase() || s.trim().slice(1).toLowerCase() === p.id) ? " " : s)).replace(/\s+/g, " ").trim();
  return { wantsVideo, mention, clean };
}

export async function tagsIn(body: string) {
  return parseTags(body, await personaNames());
}

async function usedToday() {
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM video_requests WHERE created_at > date_trunc('day', now())`;
  return n as number;
}

export async function conceptList() {
  const rows = await sql`SELECT c.id, c.title, t.name AS track FROM concepts c JOIN tracks t ON t.id = c.track_id ORDER BY t.position, c.depth`;
  return rows.map((r) => `${r.id}: ${r.title} (${r.track.split(":")[0]})`).join("\n");
}

/** Who makes it: the reviewer named with @, else the one whose style fits the question best (Haiku decides). */
async function choose(question: string, mention: string | null, conceptId: string | null) {
  const R = reviewers();
  const explainers = Object.entries(R).filter(([, r]) => EXPLAIN[r.format]);
  if (mention && R[mention] && conceptId) return { reviewerId: mention, conceptId };
  const pick = await json({
    purpose: "video-request:pick",
    model: HAIKU,
    system: "You route a viewer's question to the reviewer best suited to answer it in a short video, and tag its concept.",
    schema: Pick,
    effort: "low",
    maxTokens: 2000,
    messages: [{
      role: "user",
      content: `Question: "${question}"

Reviewers (id: style):
${explainers.map(([id, r]) => `${id}: ${EXPLAIN[r.format]}`).join("\n")}
${conceptId ? `\nThe concept is already known: ${conceptId}. Return it as concept_id.` : `\nConcepts (id: title (track)):\n${await conceptList()}`}`,
    }],
  });
  const reviewerId = mention && R[mention] ? mention : R[pick.reviewer] && EXPLAIN[R[pick.reviewer].format] ? pick.reviewer : explainers[0][0];
  const cid = conceptId ?? pick.concept_id;
  const [ok] = await sql`SELECT 1 FROM concepts WHERE id = ${cid}`;
  if (!ok) throw new Error(`unknown concept ${cid}`);
  return { reviewerId, conceptId: cid };
}

/**
 * A new comment of mine. If it asks for a video, set the request up and return true (no text reply then).
 * Over the daily limit, a short note explains and the normal text reply follows (returns false).
 */
export async function requestFromComment(commentId: number, log: (m: string) => void): Promise<boolean> {
  const [c] = await sql`SELECT cm.id, cm.video_id, cm.body, v.concept_id FROM comments cm JOIN videos v ON v.id = cm.video_id WHERE cm.id = ${commentId}`;
  const t = await tagsIn(c.body);
  if (!t.wantsVideo) return false;
  const R = reviewers();
  if ((await usedToday()) >= DAILY_LIMIT) {
    const who = t.mention && R[t.mention] ? t.mention : Object.keys(R).find((id) => EXPLAIN[R[id].format])!;
    await sql`INSERT INTO comments (video_id, parent_id, author, body) VALUES (${c.video_id}, ${c.id}, ${who},
      ${`That's ${DAILY_LIMIT} videos today, the most we make in a day, so you'll get a written answer this time.`})`;
    return false;
  }
  const { reviewerId, conceptId } = await choose(t.clean || c.body, t.mention, c.concept_id);
  const [placeholder] = await sql`INSERT INTO comments (video_id, parent_id, author, body)
    VALUES (${c.video_id}, ${c.id}, ${reviewerId}, 'Making you a video on this. It’ll appear right here in a few minutes.') RETURNING id`;
  await sql`INSERT INTO video_requests (question, concept_id, reviewer_id, source_video_id, comment_id)
    VALUES (${t.clean || c.body}, ${conceptId}, ${reviewerId}, ${c.video_id}, ${placeholder.id})`;
  log(`[requests] video asked in comment ${commentId}, ${reviewerId} on ${conceptId}`);
  processRequests(log).catch((e) => log(`[requests] failed: ${e}`));
  return true;
}

/** Same for a direct message to `personaId`. The video arrives in that chat. */
export async function requestFromMessage(personaId: string, messageId: number, log: (m: string) => void): Promise<boolean> {
  const [m] = await sql`SELECT id, body FROM messages WHERE id = ${messageId}`;
  const t = await tagsIn(m.body);
  if (!t.wantsVideo) return false;
  const R = reviewers();
  const [peer] = await sql`SELECT name FROM personas WHERE id = ${personaId}`;
  if ((await usedToday()) >= DAILY_LIMIT) {
    await sql`INSERT INTO messages (persona_id, author, body) VALUES (${personaId}, ${personaId},
      ${`That's ${DAILY_LIMIT} videos today, the most we make in a day, so here's a written answer instead.`})`;
    return false;
  }
  // in a chat with a reviewer, they make it; elsewhere the @named or best-fitting reviewer does
  const mention = t.mention ?? (R[personaId] ? personaId : null);
  const { reviewerId, conceptId } = await choose(t.clean || m.body, mention, null);
  await sql`UPDATE messages SET concept_id = ${conceptId} WHERE id = ${messageId}`;
  const text = reviewerId === personaId
    ? "Making you a video on this. It’ll appear right here in a few minutes."
    : `I’ve asked ${R[reviewerId].name} to make you a video on this. It’ll appear right here in a few minutes.`;
  const [placeholder] = await sql`INSERT INTO messages (persona_id, author, body, concept_id) VALUES (${personaId}, ${personaId}, ${text}, ${conceptId}) RETURNING id`;
  // a video on the same concept I've watched, for a picture to reuse
  const [src] = await sql`SELECT v.id FROM videos v WHERE v.concept_id = ${conceptId} AND v.status = 'ready' AND v.type NOT IN ('review', 'bite', 'answer')
    AND EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = v.id) ORDER BY v.id DESC LIMIT 1`;
  await sql`INSERT INTO video_requests (question, concept_id, reviewer_id, source_video_id, message_id)
    VALUES (${t.clean || m.body}, ${conceptId}, ${reviewerId}, ${src?.id ?? null}, ${placeholder.id})`;
  log(`[requests] video asked in a message to ${peer?.name ?? personaId}, ${reviewerId} on ${conceptId}`);
  processRequests(log).catch((e) => log(`[requests] failed: ${e}`));
  return true;
}

async function writeAnswer(req: Record<string, any>, r: Reviewer, conversation: string): Promise<Answer> {
  const [concept] = await sql`SELECT title FROM concepts WHERE id = ${req.concept_id}`;
  let source = "";
  if (req.source_video_id) {
    const [v] = await sql`SELECT v.title, v.script, p.name FROM videos v JOIN personas p ON p.id = v.persona_id WHERE v.id = ${req.source_video_id}`;
    const scenes = (v.script.scenes ?? []) as { kind: string; heading: string; narration: string }[];
    source = `\n\nSource video: "${v.title}" by ${v.name}\nIts scenes (index, kind, heading: narration):\n${scenes.map((x, i) => `${i}. ${x.kind}, "${x.heading}": ${x.narration}`).join("\n")}`;
  }
  const brief = `You are ${r.name} (${r.handle}). ${String(r.personality).trim()}
How you explain: ${EXPLAIN[r.format] ?? EXPLAIN["new-angle"]}

Concept: ${concept.title}
Their question: "${req.question}"${source}

The conversation so far (oldest first):
${conversation}${(await understandingBrief(req.concept_id)).text}`;
  const ask = (content: string) =>
    json({ purpose: `video-request:${req.id}`, model: HAIKU, system: SYSTEM, schema: Answer, effort: "high", maxTokens: 6000, messages: [{ role: "user", content }] });
  let out = await ask(brief);
  const words = (a: Answer) => `${a.body} ${a.ask}`.split(/\s+/).filter(Boolean).length;
  if (words(out) > 150) {
    const retry = await ask(`${brief}\n\nA previous attempt was ${words(out)} words, too long:\n${out.body} ${out.ask}\nRewrite it in 90 to 140 words.`);
    if (words(retry) < words(out)) out = retry;
  }
  return out;
}

let running = false;

/** Make every queued request, oldest first. Safe to call often: only one run at a time. */
export async function processRequests(log: (m: string) => void) {
  if (running) return;
  running = true;
  try {
    for (;;) {
      // claimed in one statement, so two runs (or two processes) never make the same request
      const [req] = await sql`UPDATE video_requests SET status = 'making' WHERE id = (
        SELECT id FROM video_requests WHERE status = 'queued' ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`;
      if (!req) break;
      try {
        await make(req, log);
      } catch (e) {
        log(`[requests] #${req.id} failed: ${e}`);
        await sql`UPDATE video_requests SET status = 'failed', error = ${String(e)}, done_at = now() WHERE id = ${req.id}`;
        const sorry = "Sorry, I couldn’t make that video. Try asking again in a bit.";
        if (req.comment_id) await sql`UPDATE comments SET body = ${sorry} WHERE id = ${req.comment_id}`;
        if (req.message_id) await sql`UPDATE messages SET body = ${sorry} WHERE id = ${req.message_id}`;
      }
    }
  } finally {
    running = false;
  }
}

/** Requests left half-made by a restart go back in the queue. */
export async function resumeRequests(log: (m: string) => void) {
  await sql`UPDATE video_requests SET status = 'queued' WHERE status = 'making'`;
  await processRequests(log);
}

async function make(req: Record<string, any>, log: (m: string) => void) {
  if ((await spentThisMonth("anthropic")) >= CAPS.anthropic * 0.97) throw new Error("monthly Claude budget reached");
  const R = reviewers();
  const r = R[req.reviewer_id];
  const t0 = Date.now();

  // what's been said so far, so the video doesn't repeat an explanation that didn't land
  let conversation: string;
  if (req.comment_id) {
    const thread = await sql`SELECT cm.author, cm.body FROM comments cm WHERE cm.video_id = ${req.source_video_id} AND cm.id < ${req.comment_id} ORDER BY cm.id`;
    conversation = thread.map((t) => `${t.author === "me" ? "Viewer" : t.author}: ${t.body}`).join("\n");
  } else {
    const [m] = await sql`SELECT persona_id FROM messages WHERE id = ${req.message_id}`;
    const msgs = await sql`SELECT author, body FROM messages WHERE persona_id = ${m.persona_id} AND id < ${req.message_id} ORDER BY id DESC LIMIT 12`;
    conversation = msgs.reverse().map((t) => `${t.author === "me" ? "Viewer" : t.author}: ${t.body}`).join("\n");
  }

  const a = await writeAnswer(req, r, conversation || "(nothing else yet)");
  const [concept] = await sql`SELECT title FROM concepts WHERE id = ${req.concept_id}`;
  const [v] = await sql`INSERT INTO videos (concept_id, persona_id, type, title, script, status)
    VALUES (${req.concept_id}, ${req.reviewer_id}, 'answer', ${a.title}, ${sql.json({ ...a, reviewer: req.reviewer_id, request: req.id })}, 'draft')
    RETURNING id`;
  await sql`UPDATE video_requests SET video_id = ${v.id} WHERE id = ${req.id}`;
  const dir = join(MEDIA, "videos", String(v.id));
  mkdirSync(dir, { recursive: true });

  const jobs = [
    { text: a.body, out: join(dir, "scene-0.mp3"), tts: r.tts },
    { text: a.ask, out: join(dir, "scene-1.mp3"), tts: r.tts },
  ];
  const voiced = await localVoice(jobs, log, PRIORITY.request);
  const audio = jobs.map((j) => voiced.get(j.out));
  if (audio.some((x) => !x || x.error)) throw new Error(`voice failed: ${audio.map((x) => x?.error).filter(Boolean).join("; ")}`);

  const blank = { code: null, array: null, diagram: null, compare: null, fact: null };
  const orig = req.source_video_id ? await originalScenes(req.source_video_id) : [];
  const props = {
    script: {
      title: a.title,
      takeaway: a.question,
      scenes: [
        reviewScene(a, blank, orig),
        { kind: "outro", narration: a.ask, heading: "Got it now?", lines: [], ...blank },
      ],
    },
    audio: audio.map((x, k) => ({ src: `${mediaBase()}/videos/${v.id}/scene-${k}.mp3`, duration: x!.duration, words: x!.words.filter((w) => /[a-z0-9]/i.test(w.text)) })),
    music: (() => {
      const m = pickMusic("shared", "calm", v.id);
      return m ? `${mediaBase()}/${m}` : null;
    })(),
    conceptTitle: concept.title,
    videoType: "answer",
    persona: { id: req.reviewer_id, name: r.name, handle: r.handle, color: r.visuals.color, style: "review", signature: r.signature },
  };
  writeFileSync(join(dir, "props.json"), JSON.stringify(props, null, 2));
  await sql`UPDATE videos SET status = 'rendering' WHERE id = ${v.id}`;
  const { durationS } = await render(props, join(dir, "video.mp4"), PRIORITY.request);
  await makeThumb(join(dir, "video.mp4")).catch(() => {});
  await sql`UPDATE videos SET status = 'ready', file = ${`videos/${v.id}/video.mp4`}, duration_s = ${durationS}, ready_at = now() WHERE id = ${v.id}`;
  await sql`UPDATE video_requests SET status = 'ready', done_at = now() WHERE id = ${req.id}`;

  // the "making you a video" reply becomes the video
  if (req.comment_id) {
    await sql`UPDATE comments SET body = ${a.reply}, answer_video_id = ${v.id} WHERE id = ${req.comment_id}`;
    await notify({ kind: "reply", title: `${r.name} made you a video`, body: a.title, videoId: req.source_video_id, commentId: req.comment_id });
  } else {
    const [m] = await sql`UPDATE messages SET body = ${a.reply}, answer_video_id = ${v.id}, read_at = NULL, created_at = now() WHERE id = ${req.message_id} RETURNING persona_id`;
    await notify({ kind: "dm", title: `${r.name} made you a video`, body: a.title, personaId: m.persona_id });
  }
  log(`[requests] #${req.id} ready as video #${v.id} (${durationS.toFixed(0)}s long, made in ${Math.round((Date.now() - t0) / 1000)}s)`);
}
