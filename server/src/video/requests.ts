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
import { SceneSchema, checkScene } from "./schema.ts";
import { sql } from "../db/index.ts";
import { HAIKU, json, looseJson, spentThisMonth, CAPS } from "../llm.ts";
import { notify } from "../push.ts";
import { MEDIA, mediaBase } from "../paths.ts";
import { PRIORITY, localVoice } from "../gpu.ts";
import { recentTurns, topicMemory, turnsText } from "../memory.ts";
import { withImage } from "../images.ts";
import { conceptList, questionText, tagConcept } from "../parked.ts";
export { conceptList };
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
});

const Part = z.object({
  kind: z.enum(["text", "code", "array", "diagram", "compare", "fact", "source"]),
  narration: z.string().describe("What you say while this is on screen: 1-4 short spoken sentences"),
  heading: z.string().describe("On-screen heading, 6 words max"),
  lines: z.array(z.string()).default([]).describe("text: 2-3 notes in the order you say them, 7 words max each. Otherwise []"),
  source_index: z.number().int().nullable().default(null).describe("source: index of the source video's scene to show again. Otherwise null"),
  code: SceneSchema.shape.code.default(null),
  array: SceneSchema.shape.array.default(null),
  diagram: SceneSchema.shape.diagram.default(null),
  compare: SceneSchema.shape.compare.default(null),
  fact: SceneSchema.shape.fact.default(null),
});
type Part = z.infer<typeof Part>;

const Answer = z.object({
  broad: z.boolean().default(false).describe("true when the question asks for an overview of several parts (e.g. 'the key systems of X', interview prep); false for one thing"),
  title: z.string().describe("Feed title for the video, 60 characters max, says what it answers"),
  scenes: z.array(Part).describe("1-3 scenes (up to 5 when broad), in the order you explain"),
  ask: z.string().describe("A short spoken question that checks they've got it now, one sentence"),
  question: z.string().describe("That question for the screen, 14 words max"),
  reply: z.string().describe("A one-line comment to post with the video, in your voice, 20 words max"),
});
type Answer = z.infer<typeof Answer>;

const SYSTEM = `You make a short video answering one viewer's question, in a personal app that teaches computer science
through short videos. They asked for a video because a written answer wouldn't land as well. You are one of the
app's reviewers: a character with your own voice and style (given below).

Rules:
- Length fits the question. A question about one thing ("broad": false): 90 to 140 words of narration (all scenes +
  ask together), 1-3 scenes. A question asking for an overview of several parts, like "go over the key systems of
  X" or interview prep ("broad": true): 160 to 260 words, 3-5 scenes, one part per scene, and cover every part they
  asked about. Hard limits either way. Spoken English, short sentences, contractions.
- Give the complete answer. Your personality describes how you run reviews; in an answer, keep your voice and tone
  but drop those habits: never leave a step out for them to fill in, never set a puzzle or riddle, never hold back
  the key point. The only question is the short check at the end.
- Answer exactly what they asked. Start from their confusion, not from the basics they already have.
- If something was already explained to them (in the video or the replies below) and didn't land, explain it a
  different way; never repeat the same explanation.
- Every claim must be correct. If you're not certain of something, leave it out. Never invent incidents or numbers.
- Talk to the viewer directly. Write symbols as spoken ("O of n", not "O(n)"). No code read out character by character.
- "ask" is one short question that checks they've got it; don't answer it.
- Split the explanation into scenes (1-3, or 3-5 when broad). Each scene is what's on screen while you say its narration. Show, don't
  just tell: pick the visual that teaches each part.
    code: a snippet (14 lines max, 50 characters per line max), steps highlight lines as you talk through them.
    array: values in a row (2-8 values, 6 characters each max) with pointers and highlights, for anything index based.
    diagram: layout "flow" for systems and flows (2-6 boxes), layout "tree" for any tree (up to 10 nodes, parent ->
      child edges, labels are the keys, e.g. "300 | 600" for a B-tree node; binary trees set each edge's side).
    compare: two sides, 1-3 points each, 5 words max per point.
    fact: one striking number or word, with a caption.
    source: one of the source video's scenes shown again, if its picture is exactly what you're saying.
    text: a heading and 2-3 short notes, only when nothing visual fits.
  Fill only the field matching the scene's kind; the others are null.
- Steps in code, array and diagram scenes switch when their "cue" is spoken: each cue copies, word for word, the
  first 2-5 words of the narration sentence that introduces that step.
- "reply" is the comment posted with the video: one line in your voice, no hashtags.

Reply with one JSON object only, in a \`\`\`json block, with exactly this shape:
{
  "broad": boolean,                     // true only for an overview of several parts
  "title": string,                      // feed title, 60 characters max, says what it answers
  "scenes": [                           // 1-3, or 3-5 when broad
    {
      "kind": "text" | "code" | "array" | "diagram" | "compare" | "fact" | "source",
      "narration": string,              // what you say while this is on screen
      "heading": string,                // 6 words max
      "lines": [string],                // text: 2-3 notes of 7 words max; otherwise []
      "source_index": number | null,    // source: the source video's scene index; otherwise null
      "code": null | { "language": string, "source": string, "steps": [{ "lines": [1-based line numbers], "note": string /* 8 words max */, "cue": string }] /* 1-4 */ },
      "array": null | { "values": [strings], "steps": [{ "pointers": [{ "name": "L", "index": 0 }], "highlight": [indexes], "note": string, "cue": string }] /* 1-5 */ },
      "diagram": null | { "layout": "flow" | "tree", "nodes": [{ "id": string, "label": string }],
                          "edges": [{ "from": id, "to": id, "label": string /* 1-2 words or "" */, "side": "left" | "right" | "" }],
                          "steps": [{ "highlight": [node ids], "note": string, "cue": string }] /* 1-4 */ },
      "compare": null | { "left": { "title": string, "points": [strings] }, "right": { "title": string, "points": [strings] } },
      "fact": null | { "value": string, "caption": string }
    }
  ],
  "ask": string,                        // one short spoken question that checks they've got it
  "question": string,                   // that question for the screen, 14 words max
  "reply": string                       // the comment posted with the video, 20 words max
}`;

const personaNames = async () => sql<{ id: string; name: string }[]>`SELECT id, name FROM personas`;

/** Finds "#video", "#draw", "#later", "#now" and an "@name" in a message. `clean` is the text without the tags. */
export function parseTags(body: string, people: { id: string; name: string }[]) {
  const has = (tag: string) => new RegExp(`(^|\\s)#${tag}\\b`, "i").test(body);
  let mention: string | null = null;
  for (const m of body.matchAll(/(?:^|\s)@([a-z][\w-]*)/gi)) {
    const p = people.find((x) => x.id.toLowerCase() === m[1].toLowerCase() || x.name.toLowerCase() === m[1].toLowerCase());
    if (p) { mention = p.id; break; }
  }
  const isPerson = (s: string) => people.some((p) => s.trim().slice(1).toLowerCase() === p.name.toLowerCase() || s.trim().slice(1).toLowerCase() === p.id);
  const clean = body.replace(/(^|\s)#(video|draw|later|now)\b/gi, " ").replace(/(^|\s)@[a-z][\w-]*/gi, (s) => (isPerson(s) ? " " : s)).replace(/\s+/g, " ").trim();
  return { wantsVideo: has("video"), draw: has("draw"), later: has("later"), now: has("now"), mention, clean };
}

export async function tagsIn(body: string) {
  return parseTags(body, await personaNames());
}

async function usedToday() {
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM video_requests WHERE created_at > date_trunc('day', now())`;
  return n as number;
}

/**
 * Who makes it: the reviewer named with @, else the one whose style fits the question best (Haiku decides).
 * The concept follows the question: the video's own concept unless the question is about another one.
 */
async function choose(question: string, mention: string | null, home: string | null, image?: string | null) {
  const R = reviewers();
  const explainers = Object.entries(R).filter(([, r]) => EXPLAIN[r.format]);
  const conceptId = await tagConcept(question, home, "", image);
  if (!conceptId) throw new Error("no concept fits the question");
  if (mention && R[mention]) return { reviewerId: mention, conceptId };
  const pick = await json({
    purpose: "video-request:pick",
    model: HAIKU,
    system: "You route a viewer's question to the reviewer best suited to answer it in a short video.",
    schema: Pick,
    effort: "low",
    maxTokens: 1000,
    messages: [{
      role: "user",
      content: `Question: "${question}"

Reviewers (id: style):
${explainers.map(([id, r]) => `${id}: ${EXPLAIN[r.format]}`).join("\n")}`,
    }],
  });
  const reviewerId = R[pick.reviewer] && EXPLAIN[R[pick.reviewer].format] ? pick.reviewer : explainers[0][0];
  return { reviewerId, conceptId };
}

/**
 * A new comment of mine. If it asks for a video, set the request up and return true (no text reply then).
 * Over the daily limit, a short note explains and the normal text reply follows (returns false).
 */
export async function requestFromComment(commentId: number, log: (m: string) => void): Promise<boolean> {
  const [c] = await sql`SELECT cm.id, cm.video_id, cm.body, cm.image, v.concept_id FROM comments cm JOIN videos v ON v.id = cm.video_id WHERE cm.id = ${commentId}`;
  const t = await tagsIn(c.body);
  if (!t.wantsVideo) return false;
  const R = reviewers();
  if ((await usedToday()) >= DAILY_LIMIT) {
    const who = t.mention && R[t.mention] ? t.mention : Object.keys(R).find((id) => EXPLAIN[R[id].format])!;
    await sql`INSERT INTO comments (video_id, parent_id, author, body) VALUES (${c.video_id}, ${c.id}, ${who},
      ${`That's ${DAILY_LIMIT} videos today, the most we make in a day, so you'll get a written answer this time.`})`;
    return false;
  }
  // "#video" on its own asks for a video on the question above it
  const question = c.image && !t.clean ? "Explain what this image shows."
    : (await questionText(t.clean, { commentId })) || c.body;
  const { reviewerId, conceptId } = await choose(question, t.mention, c.concept_id, c.image);
  await sql`UPDATE comments SET concept_id = ${conceptId} WHERE id = ${c.id}`;
  const [placeholder] = await sql`INSERT INTO comments (video_id, parent_id, author, body, concept_id)
    VALUES (${c.video_id}, ${c.id}, ${reviewerId}, 'Making you a video on this. It’ll appear right here in a few minutes.', ${conceptId}) RETURNING id`;
  await sql`INSERT INTO video_requests (question, concept_id, reviewer_id, source_video_id, comment_id, image)
    VALUES (${question}, ${conceptId}, ${reviewerId}, ${c.video_id}, ${placeholder.id}, ${c.image})`;
  log(`[requests] video asked in comment ${commentId}, ${reviewerId} on ${conceptId}`);
  processRequests(log).catch((e) => log(`[requests] failed: ${e}`));
  return true;
}

/** Same for a direct message to `personaId`. The video arrives in that chat. */
export async function requestFromMessage(personaId: string, messageId: number, log: (m: string) => void): Promise<boolean> {
  const [m] = await sql`SELECT id, body, room, image FROM messages WHERE id = ${messageId}`;
  const t = await tagsIn(m.body);
  if (!t.wantsVideo) return false;
  const R = reviewers();
  const [peer] = await sql`SELECT name FROM personas WHERE id = ${personaId}`;
  if ((await usedToday()) >= DAILY_LIMIT) {
    await sql`INSERT INTO messages (persona_id, author, body, room) VALUES (${personaId}, ${personaId},
      ${`That's ${DAILY_LIMIT} videos today, the most we make in a day, so here's a written answer instead.`}, ${m.room})`;
    return false;
  }
  // in a chat with a reviewer, they make it; elsewhere the @named or best-fitting reviewer does
  const mention = t.mention ?? (R[personaId] ? personaId : null);
  const question = t.clean || (m.image ? "Explain what this image shows."
    : (await questionText("", { messageId, room: m.room, personaId })) || m.body);
  const { reviewerId, conceptId } = await choose(question, mention, null, m.image);
  await sql`UPDATE messages SET concept_id = ${conceptId} WHERE id = ${messageId}`;
  const text = reviewerId === personaId
    ? "Making you a video on this. It’ll appear right here in a few minutes."
    : `I’ve asked ${R[reviewerId].name} to make you a video on this. It’ll appear right here in a few minutes.`;
  const [placeholder] = await sql`INSERT INTO messages (persona_id, author, body, concept_id, room) VALUES (${personaId}, ${personaId}, ${text}, ${conceptId}, ${m.room}) RETURNING id`;
  // a video on the same concept I've watched, for a picture to reuse
  const [src] = await sql`SELECT v.id FROM videos v WHERE v.concept_id = ${conceptId} AND v.status = 'ready' AND v.type NOT IN ('review', 'bite', 'answer')
    AND EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = v.id) ORDER BY v.id DESC LIMIT 1`;
  await sql`INSERT INTO video_requests (question, concept_id, reviewer_id, source_video_id, message_id, image)
    VALUES (${question}, ${conceptId}, ${reviewerId}, ${src?.id ?? null}, ${placeholder.id}, ${m.image})`;
  log(`[requests] video asked in a message to ${peer?.name ?? personaId}, ${reviewerId} on ${conceptId}`);
  processRequests(log).catch((e) => log(`[requests] failed: ${e}`));
  return true;
}

const VISUAL = ["code", "array", "diagram", "compare", "fact"] as const;
const BLANK = { code: null, array: null, diagram: null, compare: null, fact: null };

/** What would render badly in one answer scene. `origCount`: how many scenes the source video has. */
function sceneProblems(x: Part, origCount: number): string[] {
  if (x.kind === "source") return x.source_index == null || x.source_index < 0 || x.source_index >= origCount ? ["source_index isn't one of the source video's scenes"] : [];
  return checkScene({ held_label: "", ...BLANK, ...x, kind: x.kind });
}

const asText = (x: Part): Part => ({ ...x, ...BLANK, kind: "text", lines: x.kind === "text" ? x.lines.slice(0, 3) : [] });

export async function writeAnswer(req: Record<string, any>, r: Reviewer, conversation: string, origCount: number): Promise<Answer> {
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
Their question: "${req.question}"${req.image ? `
They attached the image above. The video can't show it, so if it matters, say what part you mean and rebuild
the relevant bit as your own visual (the code, the diagram, the numbers).` : ""}${source}

The conversation so far (oldest first):
${conversation}`;
  const ask = (content: string) =>
    // the scene shapes are too big for strict structured output, so the shape is in the prompt and checked here
    looseJson({ purpose: `video-request:${req.id}`, model: HAIKU, system: SYSTEM, schema: Answer, effort: "high", maxTokens: 20000, messages: [{ role: "user", content: withImage(content, req.image) }] });
  const spoken = (a: Answer) => [...a.scenes.map((x) => x.narration), a.ask].join(" ");
  const words = (a: Answer) => spoken(a).split(/\s+/).filter(Boolean).length;
  const problems = (a: Answer) => [
    ...(a.broad
      ? [...(a.scenes.length < 3 || a.scenes.length > 5 ? [`${a.scenes.length} scenes; a broad answer uses 3-5`] : []),
         ...(words(a) > 270 ? [`${words(a)} words of narration; keep it to 160-260`] : [])]
      : [...(a.scenes.length < 1 || a.scenes.length > 3 ? [`${a.scenes.length} scenes; use 1-3`] : []),
         ...(words(a) > 150 ? [`${words(a)} words of narration; keep it to 90-140`] : [])]),
    ...a.scenes.flatMap((x, i) => sceneProblems(x, origCount).map((m) => `scene ${i + 1} (${x.kind}): ${m}`)),
  ];
  let out = await ask(brief);
  const first = problems(out);
  if (first.length) {
    // one more go, told exactly what was wrong; keep whichever has fewer problems
    const retry = await ask(`${brief}\n\nA previous attempt had these problems:\n${first.map((m) => `- ${m}`).join("\n")}\n\nThe attempt:\n${JSON.stringify(out)}\n\nWrite it again without them.`);
    if (problems(retry).length < first.length) out = retry;
  }
  // anything still broken is shown as text instead
  out.scenes = out.scenes.slice(0, out.broad ? 5 : 3).map((x) => (sceneProblems(x, origCount).length ? asText(x) : x));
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

  // the last few turns before the request (not the "making you a video" placeholder itself); topic memory is added
  // in writeAnswer, so the video doesn't repeat an explanation that didn't land anywhere else either
  const [ph] = req.comment_id ? await sql`SELECT parent_id FROM comments WHERE id = ${req.comment_id}` : [null];
  const turns = (ph?.parent_id ? await recentTurns({ commentId: ph.parent_id }) : await recentTurns({ messageId: req.message_id }))
    .filter((t) => t.id !== req.comment_id && t.id !== req.message_id);
  const conversation = turnsText(turns);
  const seen = req.comment_id ? { commentIds: turns.map((t) => t.id) } : { messageIds: turns.map((t) => t.id) };

  const orig = req.source_video_id ? await originalScenes(req.source_video_id) : [];
  const a = await writeAnswer(req, r, (conversation || "(nothing else yet)") + (await topicMemory(req.concept_id, seen)), orig.length);
  const [concept] = await sql`SELECT title FROM concepts WHERE id = ${req.concept_id}`;
  const [v] = await sql`INSERT INTO videos (concept_id, persona_id, type, title, script, status)
    VALUES (${req.concept_id}, ${req.reviewer_id}, 'answer', ${a.title}, ${sql.json({ ...a, reviewer: req.reviewer_id, request: req.id })}, 'draft')
    RETURNING id`;
  await sql`UPDATE video_requests SET video_id = ${v.id} WHERE id = ${req.id}`;
  const dir = join(MEDIA, "videos", String(v.id));
  mkdirSync(dir, { recursive: true });

  // one clip per scene, then the closing question
  const jobs = [...a.scenes.map((x) => x.narration), a.ask].map((text, k) => ({ text, out: join(dir, `scene-${k}.mp3`), tts: r.tts }));
  const voiced = await localVoice(jobs, log, PRIORITY.request);
  const audio = jobs.map((j) => voiced.get(j.out));
  if (audio.some((x) => !x || x.error)) throw new Error(`voice failed: ${audio.map((x) => x?.error).filter(Boolean).join("; ")}`);

  const scene = (x: Part) => {
    if (x.kind === "source") return reviewScene({ body: x.narration, ask: "", question: "", heading: x.heading, lines: [], visual: x.source_index }, BLANK, orig);
    const viz = (VISUAL as readonly string[]).includes(x.kind) ? { [x.kind]: x[x.kind as (typeof VISUAL)[number]] } : {};
    return { ...BLANK, kind: x.kind, narration: x.narration, heading: x.heading, lines: x.kind === "text" ? x.lines : [], ...viz };
  };
  const props = {
    script: {
      title: a.title,
      takeaway: a.question,
      scenes: [...a.scenes.map(scene), { kind: "outro", narration: a.ask, heading: "Got it now?", lines: [], ...BLANK }],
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
    // in a creator's chat the reply stays theirs; in the room it's the reviewer who made the video who posts it
    const [m] = await sql`UPDATE messages SET body = ${a.reply}, answer_video_id = ${v.id}, read_at = NULL, created_at = now(),
      author = CASE WHEN room THEN ${req.reviewer_id} ELSE author END, persona_id = CASE WHEN room THEN ${req.reviewer_id} ELSE persona_id END
      WHERE id = ${req.message_id} RETURNING persona_id, room`;
    await notify(m.room ? { kind: "room", title: `${r.name} made you a video`, body: a.title, room: true }
      : { kind: "dm", title: `${r.name} made you a video`, body: a.title, personaId: m.persona_id });
  }
  log(`[requests] #${req.id} ready as video #${v.id} (${durationS.toFixed(0)}s long, made in ${Math.round((Date.now() - t0) / 1000)}s)`);
}
