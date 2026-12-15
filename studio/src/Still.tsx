import React from "react";
import { AbsoluteFill } from "remotion";
import { SceneView } from "./scenes";
import { C, sans } from "./theme";
import type { Persona, Scene } from "./types";

// A creator's drawing for a reply: one scene from the video toolkit (tree, flow, array, code, comparison), framed
// with who drew it and a caption. Rendered as a single 4:5 frame, the last one, when every animation has settled.
export const STILL = { width: 1080, height: 1350, frames: 60 };
export type StillProps = { scene: Scene; persona: Persona; caption: string };

export const Still: React.FC<StillProps> = ({ scene, persona, caption }) => (
  <AbsoluteFill style={{ background: C.bg, fontFamily: sans, color: C.text }}>
    <AbsoluteFill style={{ background: `radial-gradient(circle at 20% 0%, ${persona.color}22, transparent 55%)` }} />
    <div style={{ position: "absolute", top: 56, left: 110, right: 110, display: "flex", alignItems: "center", gap: 18 }}>
      <div style={{ width: 56, height: 56, borderRadius: 28, background: persona.color, color: C.bg, fontSize: 30, fontWeight: 900,
        display: "flex", alignItems: "center", justifyContent: "center" }}>{persona.name[0]}</div>
      <div style={{ fontSize: 34, fontWeight: 700 }}>{persona.name}</div>
      <div style={{ fontSize: 30, color: C.muted }}>{persona.handle}</div>
    </div>
    {/* the scene is laid out at the video's 860 px content width in a 1130 px tall box, then scaled to 90%, so a
        diagram with its heading and note fits between the header and the caption without overlapping either */}
    <div style={{ position: "absolute", top: 140, left: (STILL.width - 860 * 0.9) / 2, width: 860, height: 1130,
      transform: "scale(0.9)", transformOrigin: "top left", display: "flex", flexDirection: "column", justifyContent: "center" }}>
      <SceneView scene={scene} len={STILL.frames} persona={persona} takeaway="" index={0} words={[]} />
    </div>
    {caption ? (
      <div style={{ position: "absolute", top: 1175, left: 110, right: 110, fontSize: 38, color: C.muted, lineHeight: 1.3,
        display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{caption}</div>
    ) : null}
  </AbsoluteFill>
);
