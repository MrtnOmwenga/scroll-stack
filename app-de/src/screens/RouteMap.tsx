// The way to A2, drawn as a winding route: one stop per lesson (L9–L18, each with its topic emoji), dotted path between
// them, the sections of each lesson as pills, a pulsing ring on the current stop and a flag at the end. Plain Views
// (no SVG), so it ships as an over-the-air update.
import { useEffect, useRef } from "react";
import { Animated, Easing, View } from "react-native";
import { T } from "../components/T";
import type { SectionState, Syllabus } from "../lib/types";
import { C, F, R, S } from "../theme";

const NODE = 58;
const ROW = 112;
// horizontal position of each stop, as a share of the free width: a gentle zig-zag
const X = [0.08, 0.5, 0.88, 0.5];

export function SectionPills({ sections }: { sections: SectionState[] }) {
  return (
    <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
      {sections.map((s) => {
        const bg = s.state === "done" ? C.good : s.state === "now" ? C.accent : s.state === "open" ? C.raised : "transparent";
        const fg = s.state === "done" || s.state === "now" ? C.onAccent : s.state === "open" ? C.text : C.faint;
        return (
          <View key={s.id} style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 3,
            borderRadius: R.pill, backgroundColor: bg, borderWidth: 1, borderColor: s.state === "todo" ? C.line : bg }}>
            <T style={{ fontFamily: F.bold, fontSize: S.xs, lineHeight: 16, color: fg }}>{s.id === "Test" ? "Test" : s.id}</T>
            {s.state === "now" || s.state === "open" ? <T style={{ fontSize: S.xs, lineHeight: 16, color: fg }}>{s.done}/{s.total}</T> : null}
            {s.state === "done" ? <T style={{ fontSize: S.xs, lineHeight: 16, color: fg }}>✓</T> : null}
          </View>
        );
      })}
    </View>
  );
}

function Pulse() {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    // three pulses, then still (design review: an endless loop pulls the eye and runs the CPU for nothing)
    const loop = Animated.loop(Animated.timing(a, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: true }), { iterations: 3 });
    loop.start();
    return () => loop.stop();
  }, [a]);
  return (
    <Animated.View pointerEvents="none" style={{ position: "absolute", width: NODE, height: NODE, borderRadius: NODE / 2, borderWidth: 3,
      borderColor: C.accent, opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }),
      transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }] }} />
  );
}

export function RouteMap({ syllabus, width }: { syllabus: Syllabus; width: number }) {
  const free = Math.max(0, width - NODE);
  const stops = [...syllabus.lessons.map((l) => ({ kind: "lesson" as const, l })), { kind: "goal" as const }];
  const x = (i: number) => X[i % X.length] * free;
  return (
    <View style={{ width, height: stops.length * ROW }}>
      {/* the dotted path between stops */}
      {stops.slice(1).map((_, i) => {
        const x1 = x(i) + NODE / 2;
        const x2 = x(i + 1) + NODE / 2;
        const y1 = i * ROW + NODE / 2;
        const done = stops[i].kind === "lesson" && (stops[i] as { l: Syllabus["lessons"][number] }).l.state === "done";
        return Array.from({ length: 7 }, (_, k) => {
          const t = (k + 1) / 8;
          return (
            <View key={`${i}-${k}`} style={{ position: "absolute", left: x1 + (x2 - x1) * t - 3, top: y1 + ROW * t - 3,
              width: 6, height: 6, borderRadius: 3, backgroundColor: done ? C.good : C.line }} />
          );
        });
      })}
      {stops.map((s, i) => {
        const left = x(i);
        const labelLeft = left < free / 2;
        if (s.kind === "goal")
          return (
            <View key="goal" style={{ position: "absolute", top: i * ROW, left, width: NODE, alignItems: "center" }}>
              <View style={{ width: NODE, height: NODE, borderRadius: NODE / 2, backgroundColor: C.surface, borderWidth: 2,
                borderColor: syllabus.percent >= 100 ? C.good : C.line, alignItems: "center", justifyContent: "center" }}>
                <T style={{ fontSize: S.xl, lineHeight: 40 }}>🏁</T>
              </View>
              <T style={{ fontFamily: F.bold, marginTop: 4 }}>{syllabus.level}</T>
            </View>
          );
        const l = s.l;
        const ring = l.state === "done" ? C.good : l.state === "now" ? C.accent : C.line;
        return (
          <View key={l.lesson} style={{ position: "absolute", top: i * ROW, left: 0, width, height: ROW }}>
            <View style={{ position: "absolute", left, width: NODE, height: NODE, alignItems: "center", justifyContent: "center" }}>
              {l.state === "now" ? <Pulse /> : null}
              <View style={{ width: NODE, height: NODE, borderRadius: NODE / 2, borderWidth: 3, borderColor: ring,
                backgroundColor: l.state === "todo" ? C.ink : C.surface, alignItems: "center", justifyContent: "center", opacity: l.state === "todo" ? 0.55 : 1 }}>
                <T style={{ fontSize: S.xl, lineHeight: 40 }}>{l.emoji}</T>
              </View>
              {l.state === "done" ? (
                <View style={{ position: "absolute", right: -2, bottom: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: C.good,
                  alignItems: "center", justifyContent: "center" }}>
                  <T style={{ fontSize: S.xs, lineHeight: 16, color: C.onAccent, fontFamily: F.bold }}>✓</T>
                </View>
              ) : null}
            </View>
            <View style={[{ position: "absolute", top: 2, width: Math.max(120, free - (labelLeft ? left : free - left) - 12), gap: 4 },
              labelLeft ? { left: left + NODE + 12 } : { right: width - left + 12, alignItems: "flex-end" }]}>
              <T v="meta" color={l.state === "now" ? C.accent : C.faint}>Lektion {l.lesson}{l.state === "now" ? " · Du bist hier" : ""}</T>
              <T style={{ fontFamily: F.semibold, fontSize: S.sm, lineHeight: 18, textAlign: labelLeft ? "left" : "right",
                color: l.state === "todo" ? C.muted : C.text }} numberOfLines={2}>{l.title}</T>
              {l.state !== "todo" ? <SectionPills sections={l.sections} /> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}
