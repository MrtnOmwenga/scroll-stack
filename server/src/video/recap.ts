// Reviews: a ~20-second spoken review of a video the viewer watched days ago, by one of the
// reviewers (curriculum/personas.yaml -> reviewers), never by the creator who taught it. Each
// reviewer has a format, so a concept comes back from a new angle each time. Written by Haiku
// (cheap; the main video already did the teaching) and voiced locally (free).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import { sql } from "../db/index.ts";
import { HAIKU, json } from "../llm.ts";
import { CURRICULUM } from "../paths.ts";

const Recap = z.object({
  body: z.string().describe("The spoken review, everything before the final question"),
  ask: z.string().describe("The final spoken question, one or two sentences"),
  question: z.string().describe("That question for the screen, 14 words max"),
  heading: z.string().describe("On-screen heading for the review, 6 words max"),
  lines: z.array(z.string()).describe("2-3 on-screen notes that follow the spoken review, 7 words max each"),
});
export type Recap = z.infer<typeof Recap>;

export type Reviewer = {
  name: string;
  handle: string;
  format: "refute" | "new-angle" | "what-if";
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
- Write numbers and symbols as they should be spoken (say "O of n", not "O(n)").`;

export async function writeRecap(videoId: number, reviewerId: string): Promise<Recap> {
  const r = reviewers()[reviewerId];
  if (!r) throw new Error(`no reviewer ${reviewerId}`);
  const [v] = await sql`
    SELECT v.title, v.script, c.title AS concept, p.data AS persona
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
Its narration:
${s.scenes.map((x: { narration: string }) => x.narration).join("\n")}`;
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
