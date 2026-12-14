import { z } from "zod";

const step = {
  note: z.string().describe("On-screen note for this step, 8 words max"),
  cue: z.string().default("").describe("First 2-5 words of the narration sentence where this step starts, copied verbatim"),
};

export const SceneSchema = z.object({
  kind: z.enum(["hook", "text", "code", "array", "diagram", "compare", "fact", "outro"]),
  narration: z.string().describe("What the creator says during this scene: 1-3 short spoken sentences"),
  heading: z.string().describe("Short on-screen heading, 6 words max ('' for none)"),
  lines: z.array(z.string()).describe("text: 2-4 bullet lines of 7 words max. hook: optional one subline. Otherwise []"),
  code: z
    .object({
      language: z.string(),
      source: z.string().describe("12 lines max, 46 characters per line max"),
      steps: z.array(z.object({ ...step, lines: z.array(z.number().int()) })).describe("1-4 steps; lines are 1-based"),
    })
    .nullable(),
  array: z
    .object({
      values: z.array(z.string()).describe("3-8 short values"),
      steps: z.array(
        z.object({
          ...step,
          pointers: z.array(z.object({ name: z.string().describe("1-4 chars, e.g. L, R, i"), index: z.number().int() })),
          highlight: z.array(z.number().int()),
        }),
      ).describe("2-5 steps"),
    })
    .nullable(),
  diagram: z
    .object({
      layout: z.enum(["flow", "tree"]).catch("flow").default("flow")
        .describe("flow: boxes and arrows, 2-6 nodes. tree: a tree drawn top-down from one root, up to 10 nodes (binary trees, B-trees, heaps, tries, DOM...)"),
      nodes: z.array(z.object({ id: z.string(), label: z.string().describe("3 words max; in a tree, a node's key(s), e.g. '300' or '300 | 600'") })),
      edges: z.array(z.object({
        from: z.string(), to: z.string(), label: z.string().describe("1-2 words or ''"),
        side: z.enum(["left", "right", ""]).catch("").default("").describe("binary trees only: which child this is, so a lone child sits on the correct side; else ''"),
      })).describe("tree: parent -> child, in left-to-right order"),
      steps: z.array(z.object({ ...step, highlight: z.array(z.string()) })).describe("1-4 steps"),
    })
    .nullable(),
  compare: z
    .object({
      left: z.object({ title: z.string(), points: z.array(z.string()).describe("2-3 points, 5 words max") }),
      right: z.object({ title: z.string(), points: z.array(z.string()) }),
    })
    .nullable(),
  fact: z.object({ value: z.string().describe("very short: a number or 1-2 words"), caption: z.string() }).nullable(),
});

export const ScriptSchema = z.object({
  title: z.string().describe("Feed title, 60 characters max"),
  scenes: z.array(SceneSchema).describe("5-8 scenes; first is 'hook', last is 'outro'"),
  takeaway: z.string().describe("One-line takeaway shown on the outro, 14 words max"),
  quiz: z.object({
    question: z.string(),
    choices: z.array(z.string()).describe("exactly 4"),
    answer: z.number().int().describe("0-based index of the correct choice"),
    why: z.string().describe("one sentence"),
  }).describe("A retrieval-practice question about this video for a later quiz card"),
  pinned_question: z.string().nullable().describe("Optional 'what happens if...' scenario to pin in comments, or null"),
  pinned_answer: z.string().nullable().default(null).describe("The creator's answer to pinned_question, posted a day later"),
  mood: z.enum(["hype", "playful", "calm", "wonder", "tension", "mystery"]).catch("calm").default("calm"),
});

export type Script = z.infer<typeof ScriptSchema>;
export type VideoType = "intro" | "deep" | "pattern" | "tip" | "revisit" | "compare" | "followup";
