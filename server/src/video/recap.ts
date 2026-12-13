// Review recaps: a ~20-second spoken recap of a video the viewer has already seen, in the same
// creator's voice and style, ending on a question to answer in your head. Written by Haiku
// (cheap; the main video already did the teaching) and voiced locally by Kokoro (free).
import { z } from "zod";
import { sql } from "../db/index.ts";
import { HAIKU, json } from "../llm.ts";

const Recap = z.object({
  narration: z.string(),
  question: z.string(),
});
export type Recap = z.infer<typeof Recap>;

const SYSTEM = `You write ~20-second spoken recaps for a personal short-video app that teaches computer science.
The viewer already watched the full video some days ago; this recap brings the idea back so it sticks.

Rules:
- 45 to 65 words of narration, in the creator's voice and style. Spoken English, short sentences, contractions.
- Open by pulling the viewer back in (a quick callback to the video's hook or picture), not with "In this recap".
- Restate the one core idea and the single detail that makes it click. No new material.
- End the narration with one question the viewer should answer in their head. Then a beat. Don't answer it.
- "question" repeats that final question on its own, 14 words max (it's shown on screen).
- Write numbers and symbols as they should be spoken (say "O of n", not "O(n)").`;

export async function writeRecap(videoId: number): Promise<Recap> {
  const [v] = await sql`
    SELECT v.title, v.script, c.title AS concept, p.data AS persona
    FROM videos v JOIN concepts c ON c.id = v.concept_id JOIN personas p ON p.id = v.persona_id WHERE v.id = ${videoId}`;
  if (!v) throw new Error(`no video ${videoId}`);
  const p = v.persona;
  const s = v.script;
  const brief = `Creator: ${p.name} (${p.handle}), style: ${p.style}. Personality: ${String(p.personality).trim()}
Concept: ${v.concept}
Original video: "${v.title}"
Its takeaway: ${s.takeaway}
Its narration:
${s.scenes.map((x: { narration: string }) => x.narration).join("\n")}`;
  return json({ purpose: `recap:${videoId}`, model: HAIKU, system: SYSTEM, schema: Recap, effort: "low", maxTokens: 2000, messages: [{ role: "user", content: brief }] });
}
