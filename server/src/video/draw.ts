// Drawings in replies. A creator answering a comment or a message can add one picture when the answer has a shape
// to it (a tree, a flow, steps through an array or code, a comparison), or when I ask with "#draw". It's one scene
// from the video toolkit, written by Haiku, checked like answer-video scenes (checkScene), and rendered as a still
// on the PC (studio/src/Still.tsx). Under a cent each, no GPU. A drawing that still fails the check after one
// retry is left out; the text reply stands on its own.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { HAIKU, looseJson } from "../llm.ts";
import { MEDIA } from "../paths.ts";
import { withImage } from "../images.ts";
import { SceneSchema, checkScene } from "./schema.ts";
import { renderDrawing } from "./render.ts";

const Drawing = z.object({
  scene: SceneSchema,
  caption: z.string().describe("One line under the picture saying what to look at, 14 words max, not a copy of the reply"),
});

const SYSTEM = `You draw one picture to go with a creator's reply in an app that teaches computer science. The reply is
already written; the picture shows what it explains, so the viewer can see it at a glance.

Rules:
- One scene. kind is one of: "diagram", "array", "code", "compare", "fact". Never "text", "hook" or "outro".
    diagram: layout "flow" for systems and flows (2-6 boxes), layout "tree" for any tree (up to 10 nodes, parent ->
      child edges in left-to-right order, labels are the keys, e.g. "300 | 600" for a B-tree node; for binary trees
      set each edge's side). A back-and-forth between two parties (a handshake, request and response) is a chain
      of steps, one box per message in order, top to bottom: "Client → Server: SYN", then "Server → Client: SYN-ACK".
      No boxes for the parties themselves, and no loops.
    array: values in a row (2-8 values, 6 characters each max) with pointers and highlights.
    code: a snippet (14 lines max, 50 characters per line max), highlighted lines.
    compare: two sides, 1-3 points each, 5 words max per point.
    fact: one striking number or word, with a caption.
- Exactly ONE step (for diagram, array and code): the state that makes the point, e.g. the search path highlighted.
  Its note says what to look at, 8 words max. cue is "".
- narration is "". heading is a short title, 6 words max. lines is [].
- Use the reply's own examples and numbers, so the picture and the text match. Every detail must be correct.
- Fill only the field matching kind; set the others to null.

Reply with one JSON object only, in a \`\`\`json block:
{
  "scene": {
    "kind": "diagram" | "array" | "code" | "compare" | "fact",
    "narration": "", "heading": string, "lines": [],
    "code": null | { "language": string, "source": string, "steps": [{ "lines": [1-based line numbers], "note": string, "cue": "" }] },
    "array": null | { "values": [strings], "steps": [{ "pointers": [{ "name": "L", "index": 0 }], "highlight": [indexes], "note": string, "cue": "" }] },
    "diagram": null | { "layout": "flow" | "tree", "nodes": [{ "id": string, "label": string }],
                        "edges": [{ "from": id, "to": id, "label": string, "side": "left" | "right" | "" }],
                        "steps": [{ "highlight": [node ids], "note": string, "cue": "" }] },
    "compare": null | { "left": { "title": string, "points": [strings] }, "right": { "title": string, "points": [strings] } },
    "fact": null | { "value": string, "caption": string }
  },
  "caption": string (what to look at in this still picture, 14 words at most; never a copy of the reply, never "watch")
}`;

const KINDS = ["diagram", "array", "code", "compare", "fact"];

const problems = (d: z.infer<typeof Drawing>) => [
  ...(KINDS.includes(d.scene.kind) ? [] : [`kind "${d.scene.kind}" isn't allowed; use one of ${KINDS.join(", ")}`]),
  ...(["diagram", "array", "code"].includes(d.scene.kind) && (d.scene[d.scene.kind as "diagram"]?.steps.length ?? 0) !== 1 ? ["use exactly one step"] : []),
  ...checkScene(d.scene),
  ...(() => {
    // two arrows between the same pair of boxes are drawn on one line, so their labels pile up on each other
    const e = d.scene.diagram?.edges ?? [];
    const pairs = e.map((x) => [x.from, x.to].sort().join("|"));
    return pairs.length !== new Set(pairs).size
      ? ["two arrows join the same pair of boxes and would be drawn on top of each other; give each message or step its own box instead"] : [];
  })(),
  ...(() => {
    // the flow layout ranks boxes top to bottom by their arrows; a loop has no top, so the order comes out wrong
    const g = d.scene.diagram;
    if (!g || g.layout !== "flow") return [];
    const next = new Map<string, string[]>();
    for (const e of g.edges) next.set(e.from, [...(next.get(e.from) ?? []), e.to]);
    const state = new Map<string, number>();
    const loops = (n: string): boolean => {
      if (state.get(n) === 1) return true;
      if (state.get(n) === 2) return false;
      state.set(n, 1);
      const found = (next.get(n) ?? []).some(loops);
      state.set(n, 2);
      return found;
    };
    return g.nodes.some((n) => loops(n.id)) ? ["the arrows form a loop, which can't be laid out top to bottom; make it a chain of steps in order"] : [];
  })(),
  ...(/^\s*watch\b/i.test(d.caption) ? ["the picture is a still, nothing moves: don't say \"watch\""] : []),
  ...(d.caption.split(/\s+/).length > 14 ? ["the caption is too long: 14 words at most, and don't repeat the reply"] : []),
];

export type Persona = { id: string; name: string; handle: string; color: string };

/**
 * Draw a picture for a reply. `what`: the creator's one-line description of what to draw. `image`: one I attached,
 * if any. Returns its path under media/ and the caption, or null when no valid drawing came out.
 */
export async function draw(o: { key: string; question: string; reply: string; what: string; persona: Persona; image?: string | null }) {
  const brief = `What to draw: ${o.what}

The viewer asked: "${o.question}"
${o.persona.name}'s reply: "${o.reply}"`;
  const ask = (content: string) =>
    looseJson({ purpose: `draw:${o.key}`, model: HAIKU, system: SYSTEM, schema: Drawing, effort: "medium", maxTokens: 6000,
      messages: [{ role: "user", content: withImage(content, o.image) }] });
  let d = await ask(brief);
  let wrong = problems(d);
  if (wrong.length) {
    // one more go, told exactly what was wrong
    d = await ask(`${brief}\n\nA previous attempt had these problems:\n${wrong.map((m) => `- ${m}`).join("\n")}\n\nThe attempt:\n${JSON.stringify(d)}\n\nDraw it again without them.`);
    wrong = problems(d);
    if (wrong.length) return null;
  }
  const dir = join(MEDIA, "uploads");
  mkdirSync(dir, { recursive: true });
  const file = `draw-${o.key}.jpg`;
  await renderDrawing({
    scene: { ...d.scene, narration: "" },
    persona: { ...o.persona, style: "", signature: "" },
    caption: d.caption,
  }, join(dir, file));
  return { path: `uploads/${file}`, caption: d.caption };
}

/** For a reply's schema: the creator's choice to draw. */
export const DrawField = z.string().nullable().default(null).describe(
  "Only if a picture would make your answer clearer (a tree, a flow, steps through an array or code, a side-by-side comparison): one sentence saying exactly what to draw, using your reply's examples. Otherwise null. Never for a short, yes/no or purely conceptual answer.");

/** The line every creator prompt gets about pictures and videos. */
export const MEDIA_RULE = `- You can add one picture to your reply (the "draw" field) when the answer has a shape to it; a separate artist
  draws exactly what you describe, in the app's visual style. Most replies don't need one.
- If a short video would genuinely help more than any text could, you may end with one line suggesting they reply
  #video. Rarely; never when your text already answers it.`;
