import React from "react";
import { AbsoluteFill, Html5Audio, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FPS, PAD_S, SAFE, inter } from "./theme";
import type { VideoProps, Word } from "./types";
import { SceneView } from "./scenes";

export const sceneFrames = (duration: number) => Math.ceil((duration + PAD_S) * FPS);

export const Video: React.FC<VideoProps> = (p) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  let start = 0;
  const seqs = p.script.scenes.map((scene, i) => {
    const a = p.audio[i];
    const len = sceneFrames(a.duration + (a.think ?? 0));
    const s = { scene, a, from: start, len, i };
    start += len;
    return s;
  });

  return (
    <AbsoluteFill style={{ background: C.bg, fontFamily: inter, color: C.text }}>
      <Background color={p.persona.color} />
      {seqs.map(({ scene, a, from, len, i }) => (
        <Sequence key={i} from={from} durationInFrames={len} premountFor={15}>
          <SceneShell len={len}>
            <SceneView scene={scene} len={len} persona={p.persona} takeaway={p.script.takeaway} index={i} words={a.words} />
          </SceneShell>
          {a.src ? <Html5Audio src={a.src} /> : null}
          <Captions words={a.words} color={p.persona.color} />
          {a.think ? (
            <Sequence from={Math.ceil(a.duration * FPS)} durationInFrames={Math.ceil(a.think * FPS)}>
              <ThinkTimer seconds={a.think} color={p.persona.color} />
            </Sequence>
          ) : null}
        </Sequence>
      ))}
      {p.music ? <Html5Audio src={p.music} volume={(f) => musicVolume(f, seqs, durationInFrames)} loop /> : null}
      <Header persona={p.persona} progress={frame / durationInFrames} concept={p.conceptTitle} />
    </AbsoluteFill>
  );
};

// Music ducks under the voice and comes up in the gaps: a little louder under the hook,
// up between scenes and after the outro, faded in and out at the ends.
const DUCK = 0.08, HOOK = 0.12, OPEN = 0.35, RAMP = 8;
function musicVolume(f: number, seqs: { from: number; a: { duration: number }; i: number }[], total: number) {
  let v = OPEN;
  for (const s of seqs) {
    const a = s.from, b = s.from + Math.ceil(s.a.duration * FPS);
    const under = s.i === 0 ? HOOK : DUCK;
    // distance (frames) from this narration span; 0 inside it
    const d = f < a ? a - f : f > b ? f - b : 0;
    v = Math.min(v, under + (OPEN - under) * Math.min(1, d / RAMP));
  }
  const fade = Math.min(1, f / 10, (total - f) / 24);
  return Math.max(0, v * fade);
}

// A shrinking ring with the seconds left: "your turn" before the answer.
const ThinkTimer: React.FC<{ seconds: number; color: string }> = ({ seconds, color }) => {
  const frame = useCurrentFrame();
  const total = seconds * FPS;
  const left = Math.max(0, 1 - frame / total);
  const pop = spring({ frame, fps: FPS, config: { damping: 14 } });
  const R = 70, L = 2 * Math.PI * R;
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "flex-end", paddingBottom: 300 }}>
      <div style={{ transform: `scale(${pop})`, display: "flex", flexDirection: "column", alignItems: "center", gap: 18 }}>
        <svg width={180} height={180} viewBox="0 0 180 180">
          <circle cx={90} cy={90} r={R} stroke={`${C.text}22`} strokeWidth={12} fill="none" />
          <circle cx={90} cy={90} r={R} stroke={color} strokeWidth={12} fill="none" strokeLinecap="round"
            strokeDasharray={L} strokeDashoffset={L * (1 - left)} transform="rotate(-90 90 90)" />
          <text x={90} y={106} textAnchor="middle" fontSize={52} fontWeight={800} fill={C.text}>{Math.ceil(left * seconds)}</text>
        </svg>
        <div style={{ fontSize: 40, fontWeight: 800, color }}>your turn</div>
      </div>
    </AbsoluteFill>
  );
};

const Background: React.FC<{ color: string }> = ({ color }) => {
  const frame = useCurrentFrame();
  const drift = frame * 0.4;
  return (
    <AbsoluteFill>
      <AbsoluteFill
        style={{
          background: `radial-gradient(900px 700px at ${30 + Math.sin(frame / 90) * 10}% ${20 + Math.cos(frame / 120) * 6}%, ${color}33, transparent 70%),
                       radial-gradient(800px 800px at 90% 95%, ${color}1f, transparent 70%)`,
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage: `linear-gradient(${C.text}0a 1px, transparent 1px), linear-gradient(90deg, ${C.text}0a 1px, transparent 1px)`,
          backgroundSize: "72px 72px",
          backgroundPosition: `0 ${drift}px`,
          maskImage: "radial-gradient(ellipse at center, black 30%, transparent 80%)",
        }}
      />
    </AbsoluteFill>
  );
};

const Header: React.FC<{ persona: VideoProps["persona"]; progress: number; concept: string }> = ({ persona, progress, concept }) => (
  <AbsoluteFill style={{ pointerEvents: "none" }}>
    <div style={{ position: "absolute", top: 0, left: 0, height: 8, width: `${progress * 100}%`, background: persona.color }} />
    <div style={{ position: "absolute", top: 60, left: SAFE.left, display: "flex", alignItems: "center", gap: 18 }}>
      <div
        style={{
          width: 76, height: 76, borderRadius: 38, background: persona.color, color: C.bg,
          display: "flex", alignItems: "center", justifyContent: "center", fontSize: 40, fontWeight: 900,
        }}
      >
        {persona.name[0]}
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 34, fontWeight: 800 }}>{persona.name}</div>
        <div style={{ fontSize: 24, color: C.muted }}>{persona.handle} · {concept}</div>
      </div>
    </div>
  </AbsoluteFill>
);

// Gives each scene an entrance and exit.
const SceneShell: React.FC<{ len: number; children: React.ReactNode }> = ({ len, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 200 }, durationInFrames: 12 });
  const exit = interpolate(frame, [len - 8, len], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill
      style={{
        opacity: Math.min(enter, exit),
        transform: `translateY(${(1 - enter) * 40}px)`,
        padding: `${SAFE.top + 90}px ${SAFE.right}px ${SAFE.bottom + 260}px ${SAFE.left}px`,
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

// TikTok-style captions: show the current phrase (up to ~5 words), active word highlighted.
const Captions: React.FC<{ words: Word[]; color: string }> = ({ words, color }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  if (!words.length) return null;
  const phrases: Word[][] = [];
  let cur: Word[] = [];
  for (const w of words) {
    cur.push(w);
    if (cur.length >= 5 || /[.,!?;:]$/.test(w.text)) { phrases.push(cur); cur = []; }
  }
  if (cur.length) phrases.push(cur);
  const phrase = phrases.find((ph) => t >= ph[0].start - 0.05 && t <= ph[ph.length - 1].end + 0.25);
  if (!phrase) return null;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute", left: SAFE.left, right: SAFE.right, bottom: SAFE.bottom + 40,
          display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "4px 16px",
          fontSize: 62, fontWeight: 900, lineHeight: 1.15, textAlign: "center",
          textShadow: "0 4px 18px rgba(0,0,0,.85)",
        }}
      >
        {phrase.map((w, i) => {
          const active = t >= w.start && t < w.end + 0.08;
          return (
            <span key={i} style={{ color: active ? color : C.text }}>
              {w.text}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
