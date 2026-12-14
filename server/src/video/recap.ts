// Reviews: a ~20-second spoken review of a video the viewer watched days ago, by one of the
// reviewers (curriculum/personas.yaml -> reviewers), never by the creator who taught it. Each
// reviewer has a format, so a concept comes back from a new angle each time. Written by Haiku
// (cheap; the main video already did the teaching) and voiced locally (free).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import { understandingBrief } from "../understanding.ts";
import { sql } from "../db/index.ts";
import { HAIKU, json } from "../llm.ts";
import { CURRICULUM } from "../paths.ts";

const Recap = z.object({
  body: z.string().describe("The spoken review, everything before the final question"),
  ask: z.string().describe("The final spoken question, one or two sentences"),
  question: z.string().describe("That question for the screen, 14 words max"),
  visual: z.number().int().nullable().default(null).describe("Index of the original video's scene whose picture best supports your review, or null"),
  heading: z.string().describe("On-screen heading for the review, 6 words max"),
  lines: z.array(z.string()).describe("2-3 on-screen notes that follow the spoken review, 7 words max each"),
});
export type Recap = z.infer<typeof Recap>;

export type Reviewer = {
  name: string;
  handle: string;
  format: "refute" | "new-angle" | "what-if" | "fill-gap" | "connect" | "scenario" | "quickfire";
  tagline: string;
  personality: string;
  tts: { provider: "orpheus"; voice: string; speed: number } | { provider: "chatterbox"; ref: string; speed: number };
  visuals: { color: string; avatar: string };
  signature: string;
};

export const reviewers = (): Record<string, Reviewer> =>
  parse(readFileSync(join(CURRICULUM, "personas.yaml"), "utf8")).reviewers;

const FORMATS: Record<Reviewer["format"], string> = {
  refute: `Open with one confident, plausible wrong belief people often hold about this idea, stated as if true
("Common belief: ..."). Then say plainly that it's wrong, and show why with the detail from the video that breaks it.
Land the correct version in one clean sentence. The question asks the viewer to explain why the belief fails.`,
  "new-angle": `Bring the idea back through a fresh analogy the original video did NOT use. Keep the analogy
accurate. Optionally link it to one other concept in one sentence, but only if you're certain it works by the
same mechanism; a wrong link is far worse than none.
The question asks the viewer to say the idea back in one sentence of their own.`,
  "what-if": `Recap the core idea in two short sentences. Then change exactly one condition (input, scale,
failure, constraint) and ask what happens now. It must be answerable from the original idea plus thinking,
not new facts.`,
  "fill-gap": `Walk back through how the idea works in 3-4 short steps, but skip the one step that makes it work,
saying "...and then something happens..." at that point. The question asks the viewer for the missing step.`,
  connect: `Pair the idea with ONE other concept from the list of concepts the viewer has watched (in the brief) that
genuinely works by a shared mechanism or solves the same kind of problem. Describe both in a sentence each, without
naming the shared thing. The question asks what they have in common. If nothing in the list truly connects, use
a well-known everyday system instead. A false connection is far worse than a modest one.`,
  scenario: `Drop the viewer into a short, realistic work moment (a slow endpoint, a failing deploy, a review comment,
a confusing bug) where this idea is the key, in 2-3 sentences with concrete details. The question asks what they'd
do or check first. Don't hint at the answer.`,
  quickfire: `Say "Quick fire." Then three short recall questions about the idea, easiest first. After each of the
first two, write "..." for a beat, then the answer in a few words. The third, hardest question is the final "ask"
and stays unanswered. Keep every question under 15 words.`,
};

const SYSTEM = `You write ~20-second spoken reviews for a personal short-video app that teaches computer science.
The viewer watched another creator's full video some days ago. You are a different character, a reviewer,
bringing the idea back so it sticks. Never teach new material beyond one small link or twist.

Rules:
- 50 to 70 words of narration (body + ask together), hard limit. Count them. In your own voice and personality (given below). Spoken English, contractions.
- Write full spoken sentences, not note-style fragments ("Sorted array, pair to find" reads badly aloud).
- You may name the original creator once ("remember Dex's boss fight?"), not more.
- Follow the format given below exactly. Every claim must be correct; if unsure, leave it out.
- Talk to the viewer, never about "the original video" or "the narration".
- "body" is everything before the final question; "ask" is the final question, spoken. Don't answer it.
- "question" is the same question for the screen, 14 words max.
- "heading" and "lines" are on screen while the body plays: a short heading in your style, then 2-3 notes
  in the order the body says them, 7 words max each. Notes, not sentences.
- Write numbers and symbols as they should be spoken (say "O of n", not "O(n)").
- "visual": the original video's scenes are listed with an index. Pick the one whose picture (a diagram, array,
  code or comparison) best supports what you say, so it can play under your review. null if none fits.`;

const watchedConcepts = async (except: string) =>
  (await sql`SELECT DISTINCT c.title FROM videos v JOIN concepts c ON c.id = v.concept_id
    WHERE v.concept_id <> ${except} AND v.type NOT IN ('review', 'bite', 'answer')
      AND EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = v.id AND w.completed) LIMIT 60`).map((r) => r.title as string);

export async function writeRecap(videoId: number, reviewerId: string): Promise<Recap> {
  const r = reviewers()[reviewerId];
  if (!r) throw new Error(`no reviewer ${reviewerId}`);
  const [v] = await sql`
    SELECT v.title, v.script, v.concept_id, c.title AS concept, p.data AS persona
    FROM videos v JOIN concepts c ON c.id = v.concept_id JOIN personas p ON p.id = v.persona_id WHERE v.id = ${videoId}`;
  if (!v) throw new Error(`no video ${videoId}`);
  const s = v.script;
  const brief = `You are ${r.name} (${r.handle}). ${String(r.personality).trim()}
Your format:
${FORMATS[r.format]}

Original creator: ${v.persona.name}
Concept: ${v.concept}
Original video: "${v.title}"
Its takeaway: ${s.takeaway}
Its scenes (index, kind, heading: narration):
${s.scenes.map((x: { kind: string; heading: string; narration: string }, i: number) => `${i}. ${x.kind}, "${x.heading}": ${x.narration}`).join("\n")}${
    r.format === "connect" ? `\n\nOther concepts the viewer has watched:\n${(await watchedConcepts(v.concept_id)).join("; ") || "(none yet)"}` : ""
  }${(await understandingBrief(v.concept_id)).text}`;
  const ask = (content: string) =>
    json({ purpose: `recap:${videoId}:${reviewerId}`, model: HAIKU, system: SYSTEM, schema: Recap, effort: "medium", maxTokens: 4000, messages: [{ role: "user", content }] });
  let out = await ask(brief);
  // Haiku overshoots the length now and then; one retry with the count usually fixes it
  const words = (r: Recap) => `${r.body} ${r.ask}`.split(/\s+/).filter(Boolean).length;
  if (words(out) > 75) {
    const retry = await ask(`${brief}\n\nA previous attempt was ${words(out)} words, too long:\n${out.body} ${out.ask}\nRewrite it in 50 to 70 words.`);
    if (words(retry) < words(out)) out = retry;
  }
  return out;
}
