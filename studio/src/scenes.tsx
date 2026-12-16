import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Highlight, themes } from "prism-react-renderer";
import { C, mono } from "./theme";
import type { Persona, Scene, Word } from "./types";
import { FPS } from "./theme";

type P = { scene: Scene; len: number; persona: Persona; takeaway: string; index: number; words: Word[] };

// Which step is active. A step starts when its cue (first words of its sentence) is spoken;
// steps without a matching cue are spread evenly. Start times are kept in order.
const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "");
const cueTimes = (steps: { cue?: string }[], words: Word[], len: number) => {
  const w = words.map((x) => norm(x.text));
  let from = 0;
  let last = -1;
  return steps.map((st, k) => {
    const even = ((k / steps.length) * len * 0.9) / FPS;
    let t = even;
    const cue = (st.cue ?? "").split(/\s+/).map(norm).filter(Boolean);
    if (cue.length) {
      for (let j = from; j <= w.length - cue.length; j++) {
        if (cue.every((c, n) => w[j + n] === c)) { t = words[j].start; from = j + cue.length; break; }
      }
    }
    if (k === 0) t = 0;
    t = Math.max(t, last + 0.3);
    last = t;
    return t;
  });
};
const useStep = (steps: { cue?: string }[], len: number, words: Word[]) => {
  const frame = useCurrentFrame();
  if (steps.length <= 1) return { step: 0, startFrame: 0 };
  const times = cueTimes(steps, words, len);
  const t = frame / FPS;
  let step = 0;
  for (let k = 0; k < times.length; k++) if (t >= times[k]) step = k;
  return { step, startFrame: Math.round(times[step] * FPS) };
};
const usePop = (delay = 0) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping: 14, stiffness: 160 } });
};

const Heading: React.FC<{ text: string; color: string; size?: number }> = ({ text, color, size = 76 }) =>
  text ? (
    <div style={{ fontSize: size, fontWeight: 900, lineHeight: 1.1, marginBottom: 36 }}>
      <span style={{ boxShadow: `inset 0 -18px 0 ${color}55` }}>{text}</span>
    </div>
  ) : null;

const Note: React.FC<{ text: string; color: string }> = ({ text, color }) =>
  text ? (
    <div
      style={{
        marginTop: 38, fontSize: 46, fontWeight: 700, color: C.text, background: C.panel,
        borderLeft: `8px solid ${color}`, borderRadius: 14, padding: "18px 24px",
      }}
    >
      {text}
    </div>
  ) : null;

/** What the process is holding at this step (a waiting list, the call stack), as a row of chips. */
const Held: React.FC<{ label?: string; items?: string[]; color: string }> = ({ label, items, color }) => {
  const frame = useCurrentFrame();
  if (!label) return null;
  return (
    <div style={{ marginTop: 30 }}>
      <div style={{ fontFamily: mono, fontSize: 26, color: C.muted, letterSpacing: 1, marginBottom: 12 }}>{label.toUpperCase()}</div>
      <div style={{ display: "flex", gap: 12, minHeight: 82, padding: 12, background: C.panel, borderRadius: 16, border: `2px solid ${C.panel2}`, alignItems: "center", flexWrap: "nowrap", overflow: "hidden" }}>
        {(items ?? []).length ? (items ?? []).map((h, i) => (
          <div key={`${h}-${i}`} style={{
            fontFamily: mono, fontSize: 30, fontWeight: 700, padding: "10px 18px", borderRadius: 12,
            background: C.panel2, color: C.text, border: `2px solid ${color}`, opacity: Math.min(1, (frame + 1) / 6),
          }}>{h}</div>
        )) : <div style={{ fontFamily: mono, fontSize: 28, color: C.muted, paddingLeft: 8 }}>empty</div>}
      </div>
    </div>
  );
};

export const SceneView: React.FC<P> = (p) => {
  switch (p.scene.kind) {
    case "hook": return <Hook {...p} />;
    case "code": return p.scene.code ? <Code {...p} /> : <Text {...p} />;
    case "array": return p.scene.array ? <ArrayViz {...p} /> : <Text {...p} />;
    case "diagram": return p.scene.diagram ? <Diagram {...p} /> : <Text {...p} />;
    case "compare": return p.scene.compare ? <Compare {...p} /> : <Text {...p} />;
    case "fact": return p.scene.fact ? <Fact {...p} /> : <Text {...p} />;
    case "outro": return <Outro {...p} />;
    default: return <Text {...p} />;
  }
};

const Hook: React.FC<P> = ({ scene, persona }) => {
  const pop = usePop(2);
  const sub = usePop(14);
  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", height: "100%" }}>
      <div style={{ fontSize: 96, fontWeight: 900, lineHeight: 1.05, transform: `scale(${0.8 + 0.2 * pop})`, opacity: pop }}>
        {scene.heading}
      </div>
      {scene.lines[0] ? (
        <div style={{ fontSize: 44, color: persona.color, fontWeight: 700, marginTop: 30, opacity: sub }}>{scene.lines[0]}</div>
      ) : null}
    </div>
  );
};

const Text: React.FC<P> = ({ scene, len, persona }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const n = scene.lines.length;
  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", height: "100%" }}>
      <Heading text={scene.heading} color={persona.color} />
      {scene.lines.map((l, i) => {
        const at = (i / Math.max(n, 1)) * len * 0.75 + 6;
        const s = spring({ frame: frame - at, fps, config: { damping: 200 } });
        return (
          <div key={i} style={{ display: "flex", gap: 22, alignItems: "baseline", fontSize: 58, fontWeight: 700, margin: "18px 0", opacity: s, transform: `translateX(${(1 - s) * -40}px)` }}>
            <span style={{ color: persona.color, fontWeight: 900 }}>{n > 1 ? `${i + 1}` : "→"}</span>
            <span>{l}</span>
          </div>
        );
      })}
    </div>
  );
};

const Code: React.FC<P> = ({ scene, len, persona, words }) => {
  const code = scene.code!;
  const { step } = useStep(code.steps, len, words);
  const active = new Set(code.steps[step]?.lines ?? []);
  const source = code.source.replace(/\t/g, "    ").trimEnd();
  const nLines = source.split("\n").length;
  // shrink for long lines too: ~766px of code width inside the safe area, monospace glyphs ~0.6em wide
  const longest = Math.max(...source.split("\n").map((l) => l.length));
  const fontSize = Math.max(24, Math.min(nLines > 14 ? 30 : nLines > 10 ? 34 : 38, Math.floor(766 / (longest * 0.61))));
  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", height: "100%" }}>
      <Heading text={scene.heading} color={persona.color} size={64} />
      <Highlight code={source} language={code.language || "python"} theme={themes.nightOwl}>
        {({ tokens, getLineProps, getTokenProps }) => (
          <pre style={{ margin: 0, background: C.panel, borderRadius: 20, padding: "26px 22px", fontFamily: mono, fontSize, lineHeight: 1.45, overflow: "hidden", border: `2px solid ${C.panel2}` }}>
            {tokens.map((line, i) => {
              const on = active.size === 0 || active.has(i + 1);
              return (
                <div key={i} {...getLineProps({ line })} style={{ display: "flex", opacity: on ? 1 : 0.28, background: on && active.size ? `${persona.color}22` : "transparent", borderRadius: 6, transition: "none" }}>
                  <span style={{ width: 46, color: C.muted, flex: "none", userSelect: "none" }}>{i + 1}</span>
                  <span style={{ whiteSpace: "pre" }}>{line.map((t, k) => <span key={k} {...getTokenProps({ token: t })} />)}</span>
                </div>
              );
            })}
          </pre>
        )}
      </Highlight>
      <Held label={scene.held_label} items={code.steps[step]?.held} color={persona.color} />
      <Note text={code.steps[step]?.note ?? ""} color={persona.color} />
    </div>
  );
};

const ArrayViz: React.FC<P> = ({ scene, len, persona, words }) => {
  const arr = scene.array!;
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { step, startFrame } = useStep(arr.steps, len, words);
  const cur = arr.steps[step];
  const n = arr.values.length;
  const cell = Math.min(140, Math.floor(860 / Math.max(n, 1)) - 8);
  const move = spring({ frame: frame - startFrame, fps, config: { damping: 18 } });
  const prev = arr.steps[Math.max(0, step - 1)];
  const pointerX = (name: string) => {
    const now = cur?.pointers.find((p) => p.name === name)?.index ?? 0;
    const before = prev?.pointers.find((p) => p.name === name)?.index ?? now;
    return interpolate(move, [0, 1], [before, now]) * (cell + 8) + cell / 2;
  };
  const hl = new Set(cur?.highlight ?? []);
  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", height: "100%" }}>
      <Heading text={scene.heading} color={persona.color} size={64} />
      <div style={{ position: "relative", height: cell + 200 }}>
        <div style={{ display: "flex", gap: 8 }}>
          {arr.values.map((v, i) => (
            <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
              <div
                style={{
                  width: cell, height: cell, borderRadius: 14, display: "flex", alignItems: "center", justifyContent: "center",
                  fontFamily: mono, fontSize: Math.min(46, cell * 0.42), fontWeight: 700,
                  background: hl.has(i) ? persona.color : C.panel, color: hl.has(i) ? C.bg : C.text,
                  border: `3px solid ${hl.has(i) ? persona.color : C.panel2}`, transform: hl.has(i) ? "translateY(-6px)" : "none",
                }}
              >
                {v}
              </div>
              <div style={{ fontFamily: mono, fontSize: 22, color: C.muted, marginTop: 6 }}>{i}</div>
            </div>
          ))}
        </div>
        {(cur?.pointers ?? []).map((p, k) => (
          <div key={p.name} style={{ position: "absolute", top: cell + 44 + k * 58, left: pointerX(p.name), transform: "translateX(-50%)", display: "flex", flexDirection: "column", alignItems: "center" }}>
            <div style={{ width: 0, height: 0, borderLeft: "14px solid transparent", borderRight: "14px solid transparent", borderBottom: `20px solid ${k % 2 ? C.good : persona.color}` }} />
            <div style={{ fontFamily: mono, fontSize: 30, fontWeight: 700, color: k % 2 ? C.good : persona.color }}>{p.name}</div>
          </div>
        ))}
      </div>
      <Held label={scene.held_label} items={cur?.held} color={persona.color} />
      <Note text={cur?.note ?? ""} color={persona.color} />
    </div>
  );
};

// Top-to-bottom layered layout: a node's layer = longest path from a source.
const layout = (nodes: { id: string }[], edges: { from: string; to: string }[]) => {
  const layer = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  for (let k = 0; k < nodes.length; k++)
    for (const e of edges)
      if (layer.has(e.from) && layer.has(e.to) && layer.get(e.to)! < layer.get(e.from)! + 1 && layer.get(e.from)! + 1 < nodes.length)
        layer.set(e.to, layer.get(e.from)! + 1);
  const rows = new Map<number, string[]>();
  for (const n of nodes) (rows.get(layer.get(n.id)!) ?? rows.set(layer.get(n.id)!, []).get(layer.get(n.id)!)!).push(n.id);
  const nRows = Math.max(...rows.keys()) + 1;
  const pos = new Map<string, { x: number; y: number }>();
  for (const [r, ids] of rows) ids.forEach((id, i) => pos.set(id, { x: ((i + 0.5) / ids.length) * 860, y: (r + 0.5) * (760 / nRows) }));
  return pos;
};

// Tree layout, top-down. Binary trees (edges with a side) are placed by in-order position, so a lone child sits
// on its own side and every left subtree is left of its parent. Other trees: leaves spread evenly, each parent
// centred over its children. Returns positions and how many columns it used (to size the nodes).
const treeLayout = (nodes: { id: string }[], edges: { from: string; to: string; side?: string }[]) => {
  const ids = new Set(nodes.map((n) => n.id));
  const kids = new Map<string, { to: string; side?: string }[]>();
  const hasParent = new Set<string>();
  for (const e of edges) {
    if (!ids.has(e.from) || !ids.has(e.to) || hasParent.has(e.to)) continue;
    hasParent.add(e.to);
    (kids.get(e.from) ?? kids.set(e.from, []).get(e.from)!).push(e);
  }
  const root = nodes.find((n) => !hasParent.has(n.id))?.id ?? nodes[0].id;
  const binary = edges.some((e) => e.side === "left" || e.side === "right");
  const col = new Map<string, number>();
  const depth = new Map<string, number>();
  let next = 0;
  const seen = new Set<string>();
  const visit = (id: string, d: number) => {
    if (seen.has(id)) return;
    seen.add(id);
    depth.set(id, d);
    const ch = kids.get(id) ?? [];
    if (binary) {
      const left = ch.find((c) => c.side === "left") ?? (ch.length === 2 ? ch[0] : undefined);
      const right = ch.find((c) => c.side === "right") ?? (ch.length === 2 ? ch[1] : undefined);
      if (left) visit(left.to, d + 1);
      else if (right) next += 0.5; // a lone right child: leave a half-gap so it sits to the right
      col.set(id, next++);
      if (right) visit(right.to, d + 1);
      else if (left) next += 0.5;
    } else if (!ch.length) {
      col.set(id, next++);
    } else {
      ch.forEach((c) => visit(c.to, d + 1));
      const xs = ch.map((c) => col.get(c.to)!).filter((x) => x !== undefined);
      col.set(id, (Math.min(...xs) + Math.max(...xs)) / 2);
    }
  };
  visit(root, 0);
  for (const n of nodes) if (!col.has(n.id)) { col.set(n.id, next++); depth.set(n.id, 0); } // anything unattached
  const cols = Math.max(next, 1);
  const rows = Math.max(...depth.values()) + 1;
  const pos = new Map<string, { x: number; y: number }>();
  for (const n of nodes) pos.set(n.id, { x: ((col.get(n.id)! + 0.5) / cols) * 860, y: (depth.get(n.id)! + 0.5) * (760 / rows) });
  return { pos, cols };
};

const Diagram: React.FC<P> = ({ scene, len, persona, words }) => {
  const d = scene.diagram!;
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { step } = useStep(d.steps, len, words);
  const hl = new Set(d.steps[step]?.highlight ?? []);
  const tree = d.layout === "tree" ? treeLayout(d.nodes, d.edges) : null;
  const pos = tree ? tree.pos : layout(d.nodes, d.edges);
  // tree nodes shrink to fit their columns
  const nodeW = tree ? Math.min(250, Math.max(90, 860 / tree.cols - 14)) : 250;
  const nodeH = tree ? Math.min(96, Math.max(64, nodeW * 0.6)) : 96;
  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", height: "100%" }}>
      <Heading text={scene.heading} color={persona.color} size={64} />
      {/* with a held panel the drawing shrinks to 80% to make room for it */}
      <div style={{ height: scene.held_label ? 608 : 760, width: scene.held_label ? 688 : 860, alignSelf: "center" }}>
      <div style={{ position: "relative", width: 860, height: 760, transform: scene.held_label ? "scale(0.8)" : undefined, transformOrigin: "top left" }}>
        <svg width={860} height={760} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
          <defs>
            <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill={C.muted} />
            </marker>
          </defs>
          {d.edges.map((e, i) => {
            const a = pos.get(e.from), b = pos.get(e.to);
            if (!a || !b) return null;
            const draw = spring({ frame: frame - 6 - i * 4, fps, config: { damping: 200 } });
            const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
            const sx = a.x + (dx / L) * (nodeH / 2 + 6), sy = a.y + (dy / L) * (nodeH / 2 + 6);
            const ex = b.x - (dx / L) * (nodeH / 2 + 10), ey = b.y - (dy / L) * (nodeH / 2 + 10);
            const on = hl.has(e.from) && hl.has(e.to);
            return (
              <g key={i} opacity={draw}>
                <line x1={sx} y1={sy} x2={sx + (ex - sx) * draw} y2={sy + (ey - sy) * draw} stroke={on ? persona.color : C.muted} strokeWidth={on ? 6 : 4} markerEnd="url(#arr)" />
                {e.label ? <text x={(sx + ex) / 2 + 12} y={(sy + ey) / 2} fill={C.muted} fontSize={26} fontFamily={mono}>{e.label}</text> : null}
              </g>
            );
          })}
        </svg>
        {d.nodes.map((n, i) => {
          const p = pos.get(n.id)!;
          const s = spring({ frame: frame - i * 3, fps, config: { damping: 15 } });
          const on = hl.has(n.id);
          return (
            <div key={n.id} style={{
              position: "absolute", left: p.x - nodeW / 2, top: p.y - nodeH / 2, width: nodeW, height: nodeH,
              borderRadius: 18, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center",
              fontSize: Math.min(n.label.length > 14 ? 26 : 32, Math.floor((nodeW - 16) / Math.max(n.label.length, 1) * 1.7)), fontWeight: 800, padding: 6,
              background: on ? persona.color : C.panel, color: on ? C.bg : C.text,
              border: `3px solid ${on ? persona.color : C.panel2}`, transform: `scale(${s * (on ? 1.06 : 1)})`,
            }}>{n.label}</div>
          );
        })}
      </div>
      </div>
      <Held label={scene.held_label} items={d.steps[step]?.held} color={persona.color} />
      <Note text={d.steps[step]?.note ?? ""} color={persona.color} />
    </div>
  );
};

const Compare: React.FC<P> = ({ scene, len, persona }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const c = scene.compare!;
  const card = (side: { title: string; points: string[] }, color: string, delay: number) => (
    <div style={{ background: C.panel, borderRadius: 20, padding: "22px 26px", borderTop: `8px solid ${color}`, marginBottom: 24 }}>
      <div style={{ fontSize: 52, fontWeight: 900, marginBottom: 10, color }}>{side.title}</div>
      {side.points.map((pt, i) => {
        const s = spring({ frame: frame - delay - i * 10, fps, config: { damping: 200 } });
        return <div key={i} style={{ fontSize: 44, fontWeight: 600, margin: "10px 0", opacity: s }}>• {pt}</div>;
      })}
    </div>
  );
  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", height: "100%" }}>
      <Heading text={scene.heading} color={persona.color} size={64} />
      {card(c.left, persona.color, 4)}
      {card(c.right, C.good, Math.floor(len * 0.4))}
    </div>
  );
};

const Fact: React.FC<P> = ({ scene, persona }) => {
  const pop = usePop(3);
  const f = scene.fact!;
  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", height: "100%", textAlign: "center" }}>
      <Heading text={scene.heading} color={persona.color} size={50} />
      <div style={{ fontSize: f.value.length > 8 ? 120 : 190, fontWeight: 900, color: persona.color, transform: `scale(${pop})`, lineHeight: 1 }}>{f.value}</div>
      <div style={{ fontSize: 52, fontWeight: 700, marginTop: 30 }}>{f.caption}</div>
    </div>
  );
};

const Outro: React.FC<P> = ({ scene, persona, takeaway }) => {
  const pop = usePop(2);
  const later = usePop(20);
  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", height: "100%" }}>
      <div style={{ fontSize: 34, fontWeight: 800, color: persona.color, letterSpacing: 2, textTransform: "uppercase", opacity: pop }}>
        {scene.heading || "The takeaway"}
      </div>
      <div style={{ fontSize: 72, fontWeight: 900, lineHeight: 1.15, marginTop: 18, opacity: pop, transform: `scale(${0.9 + 0.1 * pop})` }}>
        {takeaway}
      </div>
      <div style={{ display: "flex", gap: 18, marginTop: 60, opacity: later, fontSize: 32, fontWeight: 700 }}>
        {/* inline SVG, not emoji: the render browser's emoji font swapped 🔖 for 🚀 */}
        <span style={{ background: C.panel, padding: "14px 22px", borderRadius: 99, display: "inline-flex", alignItems: "center", gap: 10 }}>
          <svg width="26" height="26" viewBox="0 0 24 24"><path fill="#fe2c55" d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.5 1.1 4.3 2.4.8-1.3 2.2-2.4 4.3-2.4 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z" /></svg>
          double-tap: got it
        </span>
        <span style={{ background: C.panel, padding: "14px 22px", borderRadius: 99, display: "inline-flex", alignItems: "center", gap: 10 }}>
          <svg width="26" height="26" viewBox="0 0 24 24"><path fill="#ffc53d" d="M12 2.5l2.9 6 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.2 1.3-6.6L2.5 9.3l6.6-.8z" /></svg>
          revisit
        </span>
      </div>
    </div>
  );
};
