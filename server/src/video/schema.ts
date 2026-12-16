import { z } from "zod";

const step = {
  note: z.string().describe("On-screen note for this step, 8 words max"),
  cue: z.string().default("").describe("First 2-5 words of the narration sentence where this step starts, copied verbatim"),
  held: z.array(z.string()).default([]).describe("Only when the scene has a held_label: what is being held at this step, in order, e.g. ['Mia', 'Owen']. Else []"),
};

export const SceneSchema = z.object({
  kind: z.enum(["hook", "text", "code", "array", "diagram", "compare", "fact", "outro"]),
  narration: z.string().describe("What the creator says during this scene: 1-3 short spoken sentences; a walkthrough scene with steps, one or two per step"),
  held_label: z.string().default("").describe("Optional panel under the visual for what the process holds between steps: 'Waiting list (oldest first)', 'Call stack', 'Locks held'. '' for none"),
  heading: z.string().describe("Short on-screen heading, 6 words max ('' for none)"),
  lines: z.array(z.string()).describe("text: 2-4 bullet lines of 7 words max. hook: optional one subline. Otherwise []"),
  code: z
    .object({
      language: z.string(),
      source: z.string().describe("12 lines max, 46 characters per line max"),
      steps: z.array(z.object({ ...step, lines: z.array(z.number().int()) })).describe("1-8 steps; lines are 1-based"),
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
      ).describe("1-8 steps"),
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
      steps: z.array(z.object({ ...step, highlight: z.array(z.string()) })).describe("1-8 steps"),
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
  scenes: z.array(SceneSchema).describe("4-9 scenes; first is 'hook', last is 'outro'"),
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

type Scene = z.infer<typeof SceneSchema>;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();

/**
 * Problems that would render badly: text that overflows, steps pointing at things that don't exist, a "tree"
 * that isn't one. Empty when the scene is fine. The model is asked to fix these once; then it falls back to text.
 */
export function checkScene(s: Scene): string[] {
  const e: string[] = [];
  const spoken = norm(s.narration);
  const cues = (steps: { cue: string }[], what: string) =>
    steps.forEach((st, i) => { if (st.cue && !spoken.includes(norm(st.cue))) e.push(`${what} step ${i + 1}: cue "${st.cue}" isn't in the narration word for word`); });
  if (s.heading.length > 40) e.push(`heading is ${s.heading.length} characters, keep it under 40`);
  switch (s.kind) {
    case "text":
      if (!s.lines.length || s.lines.length > 4) e.push("text needs 1-4 lines");
      s.lines.forEach((l) => { if (l.split(/\s+/).length > 9) e.push(`line "${l}" is too long (7 words max)`); });
      break;
    case "code": {
      const c = s.code;
      if (!c) { e.push("kind is code but code is null"); break; }
      const lines = c.source.replace(/\n+$/, "").split("\n");
      if (lines.length > 14) e.push(`code has ${lines.length} lines, 14 max`);
      lines.forEach((l, i) => { if (l.length > 50) e.push(`code line ${i + 1} is ${l.length} characters, 50 max`); });
      if (!c.steps.length || c.steps.length > 8) e.push("code needs 1-8 steps");
      if (s.held_label && lines.length > 10) e.push(`code with a held panel can have 10 lines at most; this has ${lines.length}`);
      c.steps.forEach((st, i) => st.lines.forEach((n) => { if (n < 1 || n > lines.length) e.push(`code step ${i + 1} points at line ${n}, which doesn't exist`); }));
      cues(c.steps, "code");
      break;
    }
    case "array": {
      const a = s.array;
      if (!a) { e.push("kind is array but array is null"); break; }
      if (a.values.length < 2 || a.values.length > 8) e.push(`array has ${a.values.length} values, 2-8`);
      a.values.forEach((v) => { if (v.length > 6) e.push(`array value "${v}" is too long (6 characters max)`); });
      if (!a.steps.length || a.steps.length > 8) e.push("array needs 1-8 steps");
      a.steps.forEach((st, i) => {
        for (const p of st.pointers) if (p.index < 0 || p.index >= a.values.length) e.push(`array step ${i + 1}: pointer ${p.name} at index ${p.index} is outside the array`);
        for (const h of st.highlight) if (h < 0 || h >= a.values.length) e.push(`array step ${i + 1}: highlight ${h} is outside the array`);
      });
      cues(a.steps, "array");
      break;
    }
    case "diagram": {
      const d = s.diagram;
      if (!d) { e.push("kind is diagram but diagram is null"); break; }
      const ids = new Set(d.nodes.map((n) => n.id));
      const max = d.layout === "tree" ? 10 : 6;
      if (d.nodes.length < 2 || d.nodes.length > max) e.push(`${d.layout} diagram has ${d.nodes.length} nodes, 2-${max}`);
      if (ids.size !== d.nodes.length) e.push("node ids must be unique");
      d.nodes.forEach((n) => { if (n.label.length > 18) e.push(`node label "${n.label}" is too long (18 characters max)`); });
      for (const x of d.edges) if (!ids.has(x.from) || !ids.has(x.to)) e.push(`edge ${x.from} -> ${x.to} refers to a node that doesn't exist`);
      d.steps.forEach((st, i) => st.highlight.forEach((h) => { if (!ids.has(h)) e.push(`diagram step ${i + 1} highlights "${h}", which isn't a node`); }));
      if (!d.steps.length || d.steps.length > 8) e.push("diagram needs 1-8 steps");
      if (d.layout === "tree") {
        const parents = new Map<string, number>();
        for (const x of d.edges) parents.set(x.to, (parents.get(x.to) ?? 0) + 1);
        const roots = d.nodes.filter((n) => !parents.has(n.id));
        if ([...parents.values()].some((k) => k > 1)) e.push("in a tree every node has at most one parent");
        if (roots.length !== 1) e.push(`a tree needs exactly one root (a node nobody points to); this has ${roots.length}`);
        else {
          // everything reachable from the root, with no cycles
          const kids = new Map<string, string[]>();
          for (const x of d.edges) kids.set(x.from, [...(kids.get(x.from) ?? []), x.to]);
          const seen = new Set<string>();
          const walk = (id: string) => { if (seen.has(id)) return; seen.add(id); (kids.get(id) ?? []).forEach(walk); };
          walk(roots[0].id);
          if (seen.size !== d.nodes.length) e.push("every node must hang off the root");
        }
      }
      cues(d.steps, "diagram");
      break;
    }
    case "compare": {
      const c = s.compare;
      if (!c) { e.push("kind is compare but compare is null"); break; }
      for (const side of [c.left, c.right]) {
        if (side.points.length < 1 || side.points.length > 3) e.push(`"${side.title}" needs 1-3 points`);
        side.points.forEach((p) => { if (p.split(/\s+/).length > 6) e.push(`point "${p}" is too long (5 words max)`); });
      }
      break;
    }
    case "fact":
      if (!s.fact) e.push("kind is fact but fact is null");
      else if (s.fact.value.length > 12) e.push(`fact value "${s.fact.value}" is too long (a number or 1-2 words)`);
      break;
  }
  // the held panel: a short row of chips under code, array and diagram visuals
  const steps = (s.code?.steps ?? s.array?.steps ?? s.diagram?.steps ?? []) as { held?: string[] }[];
  if (s.held_label) {
    if (!["code", "array", "diagram"].includes(s.kind)) e.push("held_label only works on code, array and diagram scenes");
    if (s.held_label.length > 32) e.push(`held_label is ${s.held_label.length} characters, 32 max`);
    steps.forEach((st, i) => {
      if ((st.held ?? []).length > 6) e.push(`step ${i + 1} holds ${st.held!.length} items, 6 max`);
      (st.held ?? []).forEach((h) => { if (h.length > 10) e.push(`held item "${h}" is too long (10 characters max)`); });
    });
  } else if (steps.some((st) => st.held?.length)) e.push("steps list held items but held_label is empty");
  return e;
}

/** Whole-script problems: every scene's, plus the narration length. */
export function checkScript(x: Script): string[] {
  const e = x.scenes.flatMap((s, i) => checkScene(s).map((m) => `scene ${i + 1} (${s.kind}): ${m}`));
  const words = x.scenes.map((s) => s.narration).join(" ").split(/\s+/).filter(Boolean).length;
  if (words < 130 || words > 400) e.push(`total narration is ${words} words; keep it within 150-380`);
  if (x.scenes[0]?.kind !== "hook") e.push("the first scene must be kind 'hook'");
  if (x.scenes.at(-1)?.kind !== "outro") e.push("the last scene must be kind 'outro'");
  return e;
}
