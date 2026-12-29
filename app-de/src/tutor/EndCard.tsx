// The end of a session (design review, 29 Dec: Duolingo shows its "session complete" at once, before saving, and that
// made the end feel 60 % quicker): what was practised, what was fixed on the second try, the way along the lesson part
// (the dot moves one stop when a step was finished), and what's next. Shown instantly; the save runs behind it.
// Confetti only when a whole part of a lesson is done (celebration for real milestones, not every round).
import { useEffect, useState } from "react";
import { View } from "react-native";
import Animated, { FadeIn, ZoomIn } from "react-native-reanimated";
import { Confetti } from "../components/Confetti";
import { T } from "../components/T";
import type { StepInfo } from "../lib/types";
import { C, F, S } from "../theme";
import { Label } from "./Bubbles";

export type Summary = { answered: number; right: number; second: number; steps: StepInfo[]; next?: string };

/** A number that rolls up from 0 (about 0.6 s). */
function Count({ to, color = C.text }: { to: number; color?: string }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!to) return;
    const t0 = Date.now();
    const id = setInterval(() => {
      const k = Math.min(1, (Date.now() - t0) / 600);
      setN(Math.round(to * (1 - (1 - k) ** 3)));
      if (k >= 1) clearInterval(id);
    }, 30);
    return () => clearInterval(id);
  }, [to]);
  return <T style={{ fontFamily: F.bold, fontSize: S.xl, lineHeight: 35, color }}>{n}</T>;
}

export function EndCard({ sum }: { sum: Summary }) {
  const last = sum.steps.at(-1);
  const partDone = !!last && last.no === last.of;
  return (
    <>
      <Label>{partDone ? `Teil ${last!.section} geschafft` : "Für heute"}</Label>
      <View style={{ flexDirection: "row", gap: 18 }}>
        <View><Count to={sum.answered} /><T v="small">geübt</T></View>
        <View><Count to={sum.right} color={C.good} /><T v="small">richtig</T></View>
        {sum.second ? <View><Count to={sum.second} color={C.warn} /><T v="small">im 2. Versuch</T></View> : null}
      </View>
      {last ? <Route step={last} /> : null}
      {sum.next ? <T v="small" color={C.text}>Als Nächstes: <T v="small" color={C.accent} style={{ fontFamily: F.semibold }}>{sum.next}</T></T> : null}
      {partDone ? <View pointerEvents="none" style={{ position: "absolute", top: -200, left: -40, right: -12, height: 600 }}><Confetti /></View> : null}
    </>
  );
}

/** The steps of this lesson part as stops; the one just finished fills in with a small pop. */
function Route({ step }: { step: StepInfo }) {
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {Array.from({ length: step.of }, (_, i) => {
          const done = i < step.no - 1;
          const now = i === step.no - 1;
          return (
            <View key={i} style={{ flexDirection: "row", alignItems: "center", flex: i < step.of - 1 ? 1 : 0 }}>
              <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: done || now ? C.accent : C.edge, alignItems: "center", justifyContent: "center" }}>
                {done ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.accent }} /> : null}
                {now ? <Animated.View entering={ZoomIn.delay(400).springify()} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.accent }} /> : null}
              </View>
              {i < step.of - 1 ? <View style={{ flex: 1, height: 2, backgroundColor: done ? C.accent : C.line }} /> : null}
            </View>
          );
        })}
      </View>
      <Animated.View entering={FadeIn.delay(600)}>
        <T v="small">Teil {step.section} · Schritt {step.no} von {step.of}{step.no === step.of ? "" : ` · noch ${step.of - step.no}`}</T>
      </Animated.View>
    </View>
  );
}
