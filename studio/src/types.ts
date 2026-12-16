// Mirrors server/src/video/schema.ts (the script Claude writes) plus render-time data.

export type Step = { note: string; cue?: string; held?: string[] };
export type CodeStep = Step & { lines: number[] };
export type ArrayStep = Step & { pointers: { name: string; index: number }[]; highlight: number[] };
export type DiagramStep = Step & { highlight: string[] };

export type Scene = {
  kind: "hook" | "text" | "code" | "array" | "diagram" | "compare" | "fact" | "outro";
  narration: string;
  held_label?: string; // a panel under the visual: what the process holds at each step
  heading: string;
  lines: string[];
  code: { language: string; source: string; steps: CodeStep[] } | null;
  array: { values: string[]; steps: ArrayStep[] } | null;
  diagram: {
    layout?: "flow" | "tree";
    nodes: { id: string; label: string }[];
    edges: { from: string; to: string; label: string; side?: "left" | "right" | "" }[];
    steps: DiagramStep[];
  } | null;
  compare: { left: { title: string; points: string[] }; right: { title: string; points: string[] } } | null;
  fact: { value: string; caption: string } | null;
};

export type Script = {
  title: string;
  scenes: Scene[];
  takeaway: string;
};

export type Word = { text: string; start: number; end: number };

export type Persona = {
  id: string;
  name: string;
  handle: string;
  color: string;
  style: string;
  signature: string;
};

export type VideoProps = {
  script: Script;
  persona: Persona;
  // one entry per scene, same order: narration audio + word timings (seconds, relative to scene start)
  // think: seconds held after the narration with a countdown (bites: time to answer before the reveal)
  audio: { src: string; duration: number; words: Word[]; think?: number }[];
  music: string | null;
  conceptTitle: string;
  videoType: string;
};
