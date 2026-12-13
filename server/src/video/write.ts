import { sql } from "../db/index.ts";
import { batchText, looseJson } from "../llm.ts";
import { ScriptSchema, type Script, type VideoType } from "./schema.ts";
import type { Angle } from "./angles.ts";

const SYSTEM = `You write scripts for short vertical videos (45-90 seconds) in a personal "TikTok for computer science" app.

The viewer: a working full-stack software engineer. Smart and busy, learns well from short videos, gets bored by lectures.. Interview-pattern code is in Python.

Each video is made by one AI "creator" persona with its own personality and style. Write in that persona's voice. Styles:
- hype-playful: energetic, game and speedrun analogies, celebrates the aha moment
- chill-clever: calm, curious, dry wit, zooms from the high level down to what really happens underneath
- story-driven: opens with a story (a real, well-known public incident only if you are certain of the facts; otherwise clearly say "imagine..." and make it hypothetical), then explains the concept through it

Video types:
- intro: first contact with the concept. Intuition first, one concrete example, why it matters.
- deep: for someone who has seen the basics but is shaky. Mechanics, trade-offs, a common misconception.
- pattern: an interview pattern. How to recognise it, the Python template, one worked example traced step by step.
- tip: a best practice they can apply at work tomorrow. What goes wrong without it, then the fix.
- compare: "when would you use X vs Y", ending with a clear rule of thumb.
- revisit: a refresher. A cool fact or a real-world problem the concept solved, plus a quick recap. Make it stick.
- followup: the viewer already knows this concept from an earlier video. Teach ONLY the new thing in the brief's
  follow-up angle (an application, a worked problem, a pitfall, what's underneath, or a comparison). At most one
  sentence of callback; never re-explain the concept itself, that's another feature's job.

Rules that make videos work:
- One idea per video. Cut anything that isn't needed for that idea.
- The first sentence is the hook and must grab in under 2 seconds: a surprising claim, a question, or a tiny story. Never "In this video", "Let's dive in", "Hey guys" or any greeting.
- Total narration 120-180 words (about 50-75 seconds). Conversational, short sentences, spoken English. Contractions are fine.
- Narration is read aloud by text-to-speech: write symbols the way you'd say them ("O of n", "two to the eight", "equals equals"), no code or markdown in narration, no emoji.
- Narration and visuals work together: the narration explains, the screen shows. Don't read the screen word for word.
- Use visuals that teach: 'array' for anything index or pointer based, 'code' for templates and real snippets, 'diagram' for systems, flows and data structures (2-6 boxes), 'compare' for trade-offs, 'fact' for one striking number, 'text' only when nothing visual fits.
- Steps inside code/array/diagram scenes switch when their "cue" is spoken: give every step a cue that copies, word for word, the first 2-5 words of the narration sentence that introduces it (each cue must appear in that scene's narration, in order). Usually one sentence per step.
- Scene 1 is kind 'hook' (heading = the punchy hook line, 8 words max). The last scene is kind 'outro': heading is the creator's signature phrase or "The takeaway", narration delivers the takeaway in one or two sentences and may end with the persona's signature line.
- Fill only the field matching each scene's kind; set the others to null (and lines to [] unless kind is text or hook).
- Be technically precise. If something is simplified, keep it true. Never invent statistics, versions or incidents.
- Tone: fun and confident, never condescending. The viewer should feel smart, not lectured.
- The quiz question tests understanding (a scenario or a "why"), not recall of wording. Four plausible choices.
- pinned_question: about one video in four gets an open, thought-provoking question; otherwise null.

Reply with one JSON object only, in a \`\`\`json block, with exactly this shape:
{
  "title": string,                      // feed title, 60 characters max
  "takeaway": string,                   // one line, 14 words max, shown on the outro
  "pinned_question": string | null,
  "quiz": { "question": string, "choices": [4 strings], "answer": 0-3, "why": string },
  "scenes": [                           // 5-8 scenes, first kind "hook", last kind "outro"
    {
      "kind": "hook" | "text" | "code" | "array" | "diagram" | "compare" | "fact" | "outro",
      "narration": string,              // 1-3 short spoken sentences
      "heading": string,                // 6 words max, "" for none
      "lines": [string],                // text: 2-4 lines of 7 words max; hook: optional one subline; else []
      "code": null | { "language": "python"|"typescript"|"go"|"sql"|"bash"|..., "source": string /* 12 lines max, 46 chars per line max */,
                       "steps": [{ "lines": [1-based line numbers], "note": string /* 8 words max */, "cue": string }] /* 1-4 */ },
      "array": null | { "values": [3-8 short strings],
                        "steps": [{ "pointers": [{ "name": "L", "index": 0 }], "highlight": [indexes], "note": string, "cue": string }] /* 2-5 */ },
      "diagram": null | { "nodes": [{ "id": string, "label": string /* 3 words max */ }] /* 2-6 */,
                          "edges": [{ "from": id, "to": id, "label": string /* 1-2 words or "" */ }],
                          "steps": [{ "highlight": [node ids], "note": string, "cue": string }] /* 1-4 */ },
      "compare": null | { "left": { "title": string, "points": [2-3 strings, 5 words max] }, "right": { same } },
      "fact": null | { "value": string /* a number or 1-2 words */, "caption": string }
    }
  ]
}`;

/** The request for one script: shared by the real-time and batch paths. */
async function scriptRequest(conceptId: string, type: VideoType, angle?: Angle) {
  const [c] = await sql`
    SELECT c.id, c.title, c.kind, t.name AS track, p.data AS persona, m.level
    FROM concepts c JOIN tracks t ON t.id = c.track_id JOIN personas p ON p.id = c.persona_id
    LEFT JOIN mastery m ON m.concept_id = c.id WHERE c.id = ${conceptId}`;
  if (!c) throw new Error(`unknown concept ${conceptId}`);
  const prereqs = await sql`SELECT c.title FROM concept_edges e JOIN concepts c ON c.id = e.prereq_id WHERE e.concept_id = ${conceptId}`;
  const next = await sql`SELECT c.title FROM concept_edges e JOIN concepts c ON c.id = e.concept_id WHERE e.prereq_id = ${conceptId} LIMIT 6`;
  const existing = await sql`SELECT type, title, script->>'takeaway' AS takeaway FROM videos
    WHERE concept_id = ${conceptId} AND type <> 'review' AND status <> 'failed' ORDER BY id`;
  const p = c.persona;

  const brief = `Creator persona:
- Name: ${p.name} (${p.handle}), style: ${p.style}
- Tagline: ${p.tagline}
- Personality: ${p.personality.trim()}
- Signature: ${p.signature}

Concept: "${c.title}" (track: ${c.track}${c.kind !== "concept" ? `, kind: ${c.kind}` : ""})
Builds on (assume the viewer has seen these): ${prereqs.map((r) => r.title).join("; ") || "nothing, this is a starting point"}
Leads to (don't teach these yet, a teaser is fine): ${next.map((r) => r.title).join("; ") || "-"}
Viewer's current level on this concept: ${c.level ?? "untested"}
Video type: ${type}
${existing.length ? `Videos already made on this concept (don't repeat them):\n${existing.map((v) => `- ${v.type}: ${v.title} (takeaway: ${v.takeaway})`).join("\n")}` : ""}
${angle ? `Follow-up angle (${angle.kind}): ${angle.title}\n${angle.brief}` : ""}

Write the script.`;

  return {
    purpose: `script:${conceptId}:${type}${angle ? `:${angle.id}` : ""}`,
    system: SYSTEM,
    messages: [{ role: "user" as const, content: brief }],
    effort: "medium" as const,
    maxTokens: 16000,
  };
}

export async function writeScript(conceptId: string, type: VideoType, angle?: Angle): Promise<Script> {
  return looseJson({ ...(await scriptRequest(conceptId, type, angle)), schema: ScriptSchema });
}

/**
 * Several scripts through the batch API at half price. A script the batch couldn't deliver
 * (refused, errored, or invalid JSON) is retried in real time, so every item still gets one.
 */
export async function writeScripts(items: { conceptId: string; type: VideoType; angle?: Angle }[], log = console.log) {
  const reqs = await Promise.all(items.map(async (it, i) => ({ id: `s${i}`, ...(await scriptRequest(it.conceptId, it.type, it.angle)) })));
  const replies = await batchText(reqs, log);
  return Promise.all(
    reqs.map(async (r) => {
      try {
        return await looseJson({ ...r, schema: ScriptSchema, prior: replies.get(r.id) ?? undefined });
      } catch (e) {
        log(`[${r.purpose}] failed: ${e}`);
        return null;
      }
    }),
  );
}
