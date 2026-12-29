// Cards you answer: multiple choice, gap, word tiles, matching pairs, free typing.
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { ActivityIndicator, Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { FadeOut, LinearTransition, runOnJS, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming, ZoomIn } from "react-native-reanimated";
import { T } from "../../components/T";
import { Tap } from "../../components/Tap";
import { buzz } from "../../lib/haptics";
import { en } from "../../lib/prefs";
import { checkAnswer } from "../../lib/bundle";
import { changedWords } from "../../lib/diff";
import { normalise } from "../../lib/types";
import { C, F, G, R, S } from "../../theme";
import { DeText } from "../DeText";
import { AnswerInput, Choices, PlayButton, styles, type CardProps } from "./common";

const shuffle = <X,>(xs: X[]) => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

export function McqCard({ card, done, onAnswer }: CardProps<"mcq">) {
  return (
    <View style={{ gap: 18 }}>
      <DeText style={styles.q}>{card.q}</DeText>
      {card.audio ? <PlayButton audio={card.audio} /> : null}
      <Choices options={card.options} answer={card.answer} done={done} onAnswer={onAnswer} />
    </View>
  );
}

export function GapCard({ card, done, onAnswer }: CardProps<"gap">) {
  const [given, setGiven] = useState<string | null>(null);
  const [before, after] = card.text.split("___");
  const ok = given !== null && card.answer.some((a) => normalise(a) === normalise(given));
  const shown = done ? (ok ? given! : card.answer[0]) : "_____";
  return (
    <View style={{ gap: 18 }}>
      <T style={styles.q}>
        <DeText inline style={styles.q}>{before ?? ""}</DeText>
        <T style={[styles.q, { color: done ? (ok ? C.good : C.accent) : C.faint }]}>{shown}</T>
        <DeText inline style={styles.q}>{after ?? ""}</DeText>
      </T>
      {card.hint ? <T v="small">Tipp: {card.hint}</T> : null}
      <AnswerInput done={done} onSubmit={(s) => {
        setGiven(s);
        onAnswer(card.answer.some((a) => normalise(a) === normalise(s)), s);
      }} />
      {done && !ok && given ? <T v="small">Du: <T v="small" color={C.bad}>{given}</T></T> : null}
    </View>
  );
}

export function TilesCard({ card, done, onAnswer }: CardProps<"tiles">) {
  const pool = useMemo(() => shuffle(card.tiles.map((t, i) => ({ t, i }))), [card.tiles]);
  const [picked, setPicked] = useState<number[]>([]);
  const built = picked.map((i) => card.tiles[i]);
  const check = () => {
    const s = normalise(built.join(" "));
    onAnswer(card.answer.some((a) => normalise(a.join(" ")) === s), built.join(" "));
  };
  return (
    <View style={{ gap: 18 }}>
      <T style={styles.q}>{card.prompt}</T>
      <View style={{ minHeight: 56, borderBottomWidth: 1, borderColor: C.line, flexDirection: "row", flexWrap: "wrap", gap: 8, paddingBottom: 10 }}>
        {picked.map((i, k) => (
          <Pressable key={k} disabled={done} onPress={() => setPicked(picked.filter((_, j) => j !== k))} style={tile(true)}>
            <T style={{ fontSize: S.body }}>{card.tiles[i]}</T>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {pool.map(({ t, i }) => (
          <Pressable key={i} disabled={done || picked.includes(i)} onPress={() => setPicked([...picked, i])}
            style={[tile(false), picked.includes(i) && { opacity: 0.2 }]}>
            <T style={{ fontSize: S.body }}>{t}</T>
          </Pressable>
        ))}
      </View>
      {done ? <T v="small">Richtig: <T v="small" color={C.good}>{card.answer[0].join(" ")}</T></T> : (
        <Pressable onPress={check} disabled={picked.length < card.tiles.length}
          style={[styles.check, picked.length < card.tiles.length && { opacity: 0.4 }]}>
          <T style={{ fontFamily: F.bold, color: C.onAccent }}>Prüfen{en(" · check") ?? ""}</T>
        </Pressable>
      )}
    </View>
  );
}
const tile = (placed: boolean) => ({
  borderWidth: 1, borderColor: placed ? C.accent : C.edge, backgroundColor: C.raised, borderRadius: R.sm, paddingHorizontal: 12, paddingVertical: 10, minHeight: 44,
});

/** Matching pairs, rebuilt (design review, 29 Dec; his report: "confusing"): start from either side (tap a word, then
 *  its partner), or drag a word onto its partner. A match flies up into one joined chip (articles in their gender
 *  colour); a wrong pick shakes with a short vibration. Graded per pair: one slip in four or more pairs still counts. */
export function MatchCard({ card, done, onAnswer }: CardProps<"match">) {
  const right = useMemo(() => shuffle(card.pairs.map((p, i) => ({ t: p[1], i }))), [card.pairs]);
  const [selL, setSelL] = useState<number | null>(null);
  const [selR, setSelR] = useState<number | null>(null);
  const [matched, setMatched] = useState<{ l: number; k: number }[]>([]);
  const [shake, setShake] = useState<{ k: number; n: number } | null>(null); // the right tile to shake (n: a counter)
  const [misses, setMisses] = useState<string[]>([]); // "Rock → das"
  const rects = useRef<Record<number, { x: number; y: number; w: number; h: number }>>({});
  const tiles = useRef<Record<number, ComponentRef<typeof View> | null>>({});
  const usedL = matched.map((m) => m.l);
  const usedR = matched.map((m) => m.k);

  const finish = (m: { l: number; k: number }[], miss: string[]) => {
    if (m.length < card.pairs.length) return;
    const fixes = [...new Set(miss.map((x) => x.split(" → ")[0]))].map((w) => `${w} → ${card.pairs.find((p) => p[0] === w)?.[1]}`);
    const ok = miss.length === 0 || (card.pairs.length >= 4 && miss.length <= 1);
    onAnswer(ok, miss.join(", ") || undefined,
      miss.length ? `All matched, with ${miss.length} wrong ${miss.length === 1 ? "pick" : "picks"} (${miss.join(", ")}). Right: ${fixes.join(", ")}.` : undefined);
  };
  /** Try left word l with right tile k: any tile with the right text counts (two "der" tiles are the same answer). */
  const tryPair = (l: number, k: number) => {
    if (done || usedL.includes(l) || usedR.includes(k)) return;
    setSelL(null);
    setSelR(null);
    if (right[k].t === card.pairs[l][1]) {
      const m = [...matched, { l, k }];
      setMatched(m);
      buzz("right");
      finish(m, misses);
    } else {
      const miss = [...misses, `${card.pairs[l][0]} → ${right[k].t}`];
      setMisses(miss);
      setShake({ k, n: Date.now() });
      buzz("wrong");
    }
  };
  const pickL = (l: number) => (selR !== null ? tryPair(l, selR) : setSelL(selL === l ? null : l));
  const pickR = (k: number) => (selL !== null ? tryPair(selL, k) : setSelR(selR === k ? null : k));
  /** A left word dropped at a point on screen: onto the right tile under it, if any. */
  const drop = (l: number, x: number, y: number) => {
    const hit = Object.entries(rects.current).find(([k, r]) => !usedR.includes(Number(k)) && x >= r.x && x <= r.x + r.w && y >= r.y - 6 && y <= r.y + r.h + 6);
    if (hit) tryPair(l, Number(hit[0]));
  };
  const measure = () => {
    for (const [k, v] of Object.entries(tiles.current)) v?.measureInWindow((x, y, w, h) => { rects.current[Number(k)] = { x, y, w, h }; });
  };
  const colour = (t: string) => (t === "der" || t === "die" || t === "das" ? G[t] : C.text);

  return (
    <View style={{ gap: 14 }}>
      <T style={styles.q}>{card.prompt}</T>
      {matched.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {matched.map(({ l, k }) => (
            <Animated.View key={l} entering={ZoomIn.springify().damping(14)} layout={LinearTransition}
              style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: R.pill,
                backgroundColor: C.raised, borderWidth: 1, borderColor: C.good + "88" }}>
              <Ionicons name="checkmark" size={14} color={C.good} />
              <T style={{ fontFamily: F.semibold, color: colour(right[k].t) }}>{right[k].t}</T>
              <T>{card.pairs[l][0]}</T>
            </Animated.View>
          ))}
        </View>
      ) : null}
      {matched.length < card.pairs.length ? (
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1, gap: 10 }}>
            {card.pairs.map((p, i) => usedL.includes(i) ? null : (
              <Animated.View key={i} exiting={FadeOut.duration(150)} layout={LinearTransition}>
                <Drag disabled={done} onStart={measure} onDrop={(x, y) => drop(i, x, y)} onTap={() => pickL(i)}
                  style={[styles.choice, selL === i && { borderColor: C.accent, borderWidth: 2 }]}>
                  <T>{p[0]}</T>
                </Drag>
              </Animated.View>
            ))}
          </View>
          <View style={{ flex: 1, gap: 10 }}>
            {right.map(({ t, i }, k) => usedR.includes(k) ? null : (
              <Animated.View key={i} exiting={FadeOut.duration(150)} layout={LinearTransition}>
                <Shake n={shake?.k === k ? shake.n : 0}>
                  <View ref={(v) => { tiles.current[k] = v; }} collapsable={false}>
                    <Tap disabled={done} onPress={() => pickR(k)} quiet
                      style={[styles.choice, selR === k && { borderColor: C.accent, borderWidth: 2 }, shake?.k === k && { borderColor: C.bad }]}>
                      <T color={colour(t)} style={{ fontFamily: colour(t) === C.text ? F.regular : F.semibold }}>{t}</T>
                    </Tap>
                  </View>
                </Shake>
              </Animated.View>
            ))}
          </View>
        </View>
      ) : null}
      {!done && matched.length < card.pairs.length ? <T v="small">Tap a word, then its partner, on either side. Or drag a word on the left onto its partner.</T> : null}
    </View>
  );
}

/** A tile you can tap or drag (it lifts a little while held). */
function Drag({ children, style, disabled, onTap, onStart, onDrop }: { children: ReactNode; style: StyleProp<ViewStyle>; disabled?: boolean;
  onTap: () => void; onStart: () => void; onDrop: (x: number, y: number) => void }) {
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const lift = useSharedValue(0);
  // starts on a sideways move only, so scrolling the chat over a tile still works
  const pan = Gesture.Pan().enabled(!disabled).activeOffsetX([-10, 10]).failOffsetY([-14, 14])
    .onStart(() => { lift.value = withSpring(1); runOnJS(onStart)(); })
    .onUpdate((e) => { x.value = e.translationX; y.value = e.translationY; })
    .onEnd((e) => {
      runOnJS(onDrop)(e.absoluteX, e.absoluteY);
      x.value = withSpring(0); y.value = withSpring(0); lift.value = withSpring(0);
    });
  const tap = Gesture.Tap().enabled(!disabled).onEnd(() => { runOnJS(onTap)(); });
  const st = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: 1 + lift.value * 0.06 }],
    zIndex: lift.value > 0.01 ? 10 : 0,
    shadowOpacity: lift.value * 0.4, elevation: lift.value * 8,
  }));
  return <GestureDetector gesture={Gesture.Exclusive(pan, tap)}><Animated.View style={[style, st]}>{children}</Animated.View></GestureDetector>;
}

/** Shakes its child sideways whenever `n` changes (a wrong pick). */
function Shake({ n, children }: { n: number; children: ReactNode }) {
  const dx = useSharedValue(0);
  useEffect(() => {
    if (!n) return;
    dx.value = withSequence(withTiming(-8, { duration: 50 }), withRepeat(withTiming(8, { duration: 70 }), 4, true), withTiming(0, { duration: 50 }));
  }, [n, dx]);
  const st = useAnimatedStyle(() => ({ transform: [{ translateX: dx.value }] }));
  return <Animated.View style={st}>{children}</Animated.View>;
}

export function TypeCard({ card, done, onAnswer }: CardProps<"type">) {
  const [busy, setBusy] = useState(false);
  const [given, setGiven] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [corrected, setCorrected] = useState<string | null>(null);
  const submit = async (s: string) => {
    setGiven(s);
    if (card.answer.some((a) => normalise(a) === normalise(s))) return onAnswer(true, s);
    setBusy(true);
    try {
      const prompt = card.questions?.length ? `${card.prompt}\n${card.questions.map((q, i) => `${i + 1}. ${q}`).join("\n")}` : card.prompt;
      const v = await checkAnswer({ prompt, answer: card.answer, given: s, scope: card.scope }); // the PC, or Claude directly
      const fixed = v.corrected && normalise(v.corrected) !== normalise(s) ? v.corrected : null;
      setCorrected(fixed);
      onAnswer(v.correct, s, v.feedback || undefined);
    } catch {
      setOffline(true); // neither the PC nor Claude: compare with the model answer yourself (the answer is queued)
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 18 }}>
      <T style={styles.q}>{card.prompt}</T>
      {card.questions?.length ? (
        <View style={{ gap: 8 }}>
          {card.questions.map((q, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 10 }}>
              <T v="heading" color={C.accent} style={{ width: 18 }}>{i + 1}</T>
              <DeText style={{ flex: 1 }}>{q}</DeText>
            </View>
          ))}
        </View>
      ) : null}
      <AnswerInput done={done || busy || offline} onSubmit={submit} placeholder="Auf Deutsch …" multiline tall={card.long} />
      {busy ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <ActivityIndicator size="small" color={C.accent} />
          <T v="small">Wird geprüft … (checking)</T>
        </View>
      ) : null}
      {corrected && given ? (
        <View style={{ padding: 12, borderRadius: R.md, backgroundColor: C.raised, gap: 4 }}>
          <T v="meta">Korrigiert</T>
          <T style={{ fontSize: S.body, lineHeight: 25 }}>
            {changedWords(given, corrected).map((x, i) => (
              <T key={i} style={{ fontSize: S.body, lineHeight: 25, fontFamily: x.changed ? F.bold : F.regular, color: x.changed ? C.accent : C.text }}>
                {x.w}{" "}
              </T>
            ))}
          </T>
        </View>
      ) : null}
      {offline && !done ? (
        <View style={{ gap: 10 }}>
          <T v="small">The tutor couldn&apos;t check this just now. Try again, or compare with this model answer and mark it yourself:</T>
          <DeText color={C.accent}>{card.answer[0]}</DeText>
          <Pressable style={[styles.choice, { alignItems: "center" }]} onPress={() => { setOffline(false); if (given) submit(given); }}>
            <T>Nochmal prüfen <T v="small">· check again</T></T>
          </Pressable>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Pressable style={[styles.choice, { flex: 1, alignItems: "center" }]} onPress={() => onAnswer(true, given ?? "")}>
              <T>Hatte ich ✓</T><T v="small">I got it right</T>
            </Pressable>
            <Pressable style={[styles.choice, { flex: 1, alignItems: "center" }]} onPress={() => onAnswer(false, given ?? "")}>
              <T>Nicht ganz</T><T v="small">not quite</T>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}
