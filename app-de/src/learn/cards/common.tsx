import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from "react-native";
import { T } from "../../components/T";
import { Tap } from "../../components/Tap";
import { en } from "../../lib/prefs";
import { isSlow, pause, play, position, resume, say, seek, setRate, setSlow, stop, timesOf, type PlayState } from "../../lib/sound";
import type { Served } from "../../lib/types";
import { C, F, R, S } from "../../theme";
import { DeText } from "../DeText";

export type Answer = (correct: boolean, given?: string, note?: string) => void;
export type CardProps<K extends Served["type"]> = { card: Extract<Served, { type: K }>; done: boolean; onAnswer: Answer };

/** Answer buttons. Tapping an option only selects it (so tapping a word in it for its meaning can't answer by mistake,
 *  his feedback 26 Dec); "Prüfen" answers. Then the right one turns green and a wrong choice red. */
export function Choices({ options, answer, done, onAnswer }: { options: string[]; answer: number; done: boolean; onAnswer: Answer }) {
  const [chosen, setChosen] = useState<number | null>(null);
  // shown in a shuffled order, so the right answer's position never gives it away (i stays the option's own index)
  const order = useMemo(() => {
    const o = options.map((_, i) => i);
    for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
    return o;
  }, [options]);
  return (
    <View style={{ gap: 10 }}>
      {order.map((i) => {
        const o = options[i];
        const showRight = done && i === answer;
        const showWrong = done && chosen === i && i !== answer;
        const picked = !done && chosen === i;
        return (
          <Tap
            key={i}
            disabled={done}
            onPress={() => setChosen(i)}
            style={[styles.choice, { flexDirection: "row", alignItems: "center", gap: 12 },
              picked && { borderColor: C.accent, borderWidth: 2 },
              showRight && { borderColor: C.good },
              showWrong && { borderColor: C.bad }]}
          >
            {/* ✓ / ✗ as well as the colour (design review: never colour alone) */}
            <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: showRight || showWrong ? 0 : 2, alignItems: "center", justifyContent: "center",
              borderColor: picked ? C.accent : C.faint, backgroundColor: showRight ? C.good + "33" : showWrong ? C.bad + "33" : "transparent" }}>
              {showRight ? <Ionicons name="checkmark" size={15} color={C.good} />
                : showWrong ? <Ionicons name="close" size={15} color={C.bad} />
                : picked ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.accent }} /> : null}
            </View>
            <View style={{ flex: 1 }}><DeText inline>{o}</DeText></View>
          </Tap>
        );
      })}
      {!done ? (
        <Tap onPress={() => chosen !== null && onAnswer(chosen === answer, options[chosen])} disabled={chosen === null}
          style={[styles.check, chosen === null && { opacity: 0.4 }]}>
          <T style={{ fontFamily: F.bold, color: C.onAccent }}>Prüfen{en(" · check") ?? ""}</T>
        </Tap>
      ) : null}
    </View>
  );
}

/** A one-line answer box with a check button (Enter also checks). */
export function AnswerInput({ done, onSubmit, placeholder, multiline, tall }: { done: boolean; onSubmit: (s: string) => void; placeholder?: string; multiline?: boolean; tall?: boolean }) {
  const [v, setV] = useState("");
  const go = () => { if (v.trim() && !done) onSubmit(v.trim()); };
  return (
    <View style={{ gap: 10 }}>
      <TextInput
        value={v}
        onChangeText={setV}
        editable={!done}
        placeholder={placeholder ?? "Antwort …"}
        placeholderTextColor={C.faint}
        autoCapitalize="none"
        autoCorrect={false}
        multiline={multiline}
        submitBehavior={tall ? "newline" : multiline ? "submit" : "blurAndSubmit"}
        onSubmitEditing={go}
        returnKeyType="done"
        style={[styles.input, multiline && { minHeight: tall ? 180 : 70, textAlignVertical: "top" }]}
      />
      {!done ? (
        <Tap onPress={go} disabled={!v.trim()} style={[styles.check, !v.trim() && { opacity: 0.4 }]}>
          <T style={{ fontFamily: F.bold, color: C.onAccent }}>Prüfen{en(" · check") ?? ""}</T>
        </Tap>
      ) : null}
    </View>
  );
}

/** Seconds as 0:07. */
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/** The bar under whatever is playing: drag (or tap) it to jump anywhere, ↺ goes back 5 seconds. It follows the one
 *  player in sound.ts, so it works for any clip; show it only while something you started is playing or paused. */
export function SeekRow({ color = C.accent }: { color?: string }) {
  const [pos, setPos] = useState(position());
  const [drag, setDrag] = useState<number | null>(null); // 0..1 while the finger is on the bar
  const bar = useRef({ x0: 0, w: 1 });
  useEffect(() => {
    const id = setInterval(() => setPos(position()), 250);
    return () => clearInterval(id);
  }, []);
  const frac = drag ?? (pos.len > 0 ? Math.min(1, pos.t / pos.len) : 0);
  const at = (pageX: number) => Math.max(0, Math.min(1, (pageX - bar.current.x0) / bar.current.w));
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <View
          onLayout={(e) => { bar.current.w = Math.max(1, e.nativeEvent.layout.width); }}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={(e) => { bar.current.x0 = e.nativeEvent.pageX - e.nativeEvent.locationX; setDrag(at(e.nativeEvent.pageX)); }}
          onResponderMove={(e) => setDrag(at(e.nativeEvent.pageX))}
          onResponderRelease={(e) => { const f = at(e.nativeEvent.pageX); setDrag(null); seek(f * pos.len); setPos({ ...pos, t: f * pos.len }); }}
          style={{ height: 44, justifyContent: "center" }}
          accessibilityLabel="Position · drag to jump"
        >
          <View pointerEvents="none" style={{ height: 4, borderRadius: 2, backgroundColor: C.line }}>
            <View style={{ width: `${frac * 100}%`, height: 4, borderRadius: 2, backgroundColor: color }} />
          </View>
          <View pointerEvents="none" style={{ position: "absolute", left: `${frac * 100}%`, marginLeft: -8, width: 16, height: 16,
            borderRadius: 8, backgroundColor: color }} />
        </View>
        <T v="meta">{mmss(frac * pos.len)} / {mmss(pos.len)}</T>
      </View>
      <Tap onPress={() => { const t = Math.max(0, pos.t - 5); seek(t); setPos({ ...pos, t }); }} label="5 Sekunden zurück"
        style={{ alignItems: "center", justifyContent: "center", minWidth: 48, minHeight: 48 }}>
        <Ionicons name="refresh" size={20} color={color} style={{ transform: [{ scaleX: -1 }] }} />
        <T v="meta">5 s</T>
      </Tap>
    </View>
  );
}

/** 1× / 0,8×: one switch for all audio (kept on the phone); changes what's playing right away. */
export function SpeedToggle({ onChange }: { onChange?: (slow: boolean) => void }) {
  const [slow, setSlowState] = useState(isSlow());
  const flip = () => { const v = !slow; setSlow(v); setSlowState(v); setRate(v ? 0.8 : 1); onChange?.(v); };
  return (
    <Tap onPress={flip} label={slow ? "Normal speed" : "Slower: 0.8 times"} size={{ h: 40 }}
      style={{ paddingHorizontal: 14, height: 40, borderRadius: R.pill, borderWidth: 1, justifyContent: "center",
        borderColor: slow ? C.accent : C.edge, backgroundColor: slow ? C.accent + "22" : "transparent" }}>
      <T style={{ fontFamily: F.semibold, fontSize: S.sm, lineHeight: 19, color: slow ? C.accent : C.muted }}>{slow ? "0,8×" : "1×"}</T>
    </Tap>
  );
}

/** A sentence that lights up word by word while it's spoken (karaoke listening, design review 29 Dec). Follows the one
 *  player in sound.ts; the timings come from the voice (or are spread over the length for older audio). */
export function Karaoke({ text, size = S.body }: { text: string; size?: number }) {
  const [at, setAt] = useState(-1);
  useEffect(() => {
    const id = setInterval(() => {
      const p = position();
      if (!p.len) return;
      const w = timesOf(text, p.len);
      setAt(w.findIndex((x) => p.t >= x.s && p.t < x.e + 0.05));
    }, 80);
    return () => clearInterval(id);
  }, [text]);
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <T style={{ fontSize: size, lineHeight: Math.round(size * 1.45) }}>
      {words.map((w, i) => (
        <T key={i} style={{ fontSize: size, lineHeight: Math.round(size * 1.45), color: i === at ? C.onAccent : i < at ? C.text : C.muted,
          backgroundColor: i === at ? C.accent : "transparent", fontFamily: i === at ? F.semibold : F.regular }}>{w}</T>
      )).flatMap((x, i) => (i ? [" ", x] : [x]))}
    </T>
  );
}

/** Audio player for a whole file or a stretch of one: play/pause, a bar to drag to any point, ↺ 5 s, 1× / 0,8×. */
export function PlayButton({ audio, start, end, label = "Anhören" }: { audio: string; start?: number; end?: number; label?: string }) {
  const [state, setState] = useState<PlayState>("idle");
  const tap = () => {
    if (state === "idle") play(audio, { start, end, rate: isSlow() ? 0.8 : 1, onChange: setState }).catch(() => setState("idle"));
    else if (state === "playing") pause();
    else if (state === "paused") resume();
    else stop();
  };
  return <Player state={state} onTap={tap} label={label} />;
}

/** The player's look, for any audio: round play/pause, then the seek bar while it plays (the label before), then the
 *  speed. `state` is what this player is doing (idle when another sound plays). */
export function Player({ state, onTap, label, onSpeed }: { state: PlayState; onTap: () => void; label: string; onSpeed?: (slow: boolean) => void }) {
  const on = state === "playing" || state === "paused";
  return (
    <View style={{ gap: 8, padding: 10, borderRadius: R.lg, backgroundColor: C.raised }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Tap onPress={onTap} label={state === "playing" ? "Pause" : label}
          style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.accent, alignItems: "center", justifyContent: "center" }}>
          {state === "loading" ? <ActivityIndicator size="small" color={C.onAccent} />
            : <Ionicons name={state === "playing" ? "pause" : "play"} size={22} color={C.onAccent} style={state === "playing" ? undefined : { marginLeft: 2 }} />}
        </Tap>
        <View style={{ flex: 1 }}>
          {on ? <SeekRow /> : (
            <T style={{ fontFamily: F.bold }}>{state === "loading" ? "Lädt …" : label}</T>
          )}
        </View>
        <SpeedToggle onChange={onSpeed} />
      </View>
    </View>
  );
}

/** A speaker icon for a word or sentence: a spinner while the PC makes or sends the audio, then the sound waves. */
export function SpeakIcon({ state, size = 20, color = C.accent }: { state: PlayState; size?: number; color?: string }) {
  if (state === "loading") return <ActivityIndicator size="small" color={color} style={{ width: size, height: size }} />;
  return <Ionicons name={state === "playing" ? "volume-high" : "volume-medium-outline"} size={size} color={color} />;
}

/** Tap to hear a German word or sentence. */
export function useSay() {
  const [state, setState] = useState<PlayState>("idle");
  const speak = (text: string) => { if (state === "idle") say(text, setState).catch(() => setState("idle")); else stop(); };
  return { state, speak };
}

/** "Show the English" under a German text. */
export function EnToggle({ en: text }: { en?: string }) {
  const [open, setOpen] = useState(false);
  if (!text) return null;
  return open ? (
    <Pressable onPress={() => setOpen(false)}><T v="small" style={{ fontStyle: "italic" }}>{text}</T></Pressable>
  ) : (
    <Tap onPress={() => setOpen(true)} quiet style={{ minHeight: 40, justifyContent: "center", alignSelf: "flex-start" }}><T v="small" color={C.muted}>Englisch zeigen{en(" · show English") ?? ""}</T></Tap>
  );
}

export const styles = StyleSheet.create({
  choice: { borderWidth: 1, borderColor: C.edge, backgroundColor: C.surface, borderRadius: R.md, paddingVertical: 13, paddingHorizontal: 16, minHeight: 48 },
  input: { borderWidth: 1, borderColor: C.edge, backgroundColor: C.raised, borderRadius: R.md, paddingHorizontal: 14, paddingVertical: 12,
    color: C.text, fontFamily: F.regular, fontSize: S.body },
  check: { minHeight: 48, borderRadius: R.md, backgroundColor: C.accent, alignItems: "center", justifyContent: "center" },
  play: { flexDirection: "row", alignItems: "center", gap: 12, alignSelf: "flex-start", backgroundColor: C.accent, borderRadius: R.pill,
    paddingVertical: 10, paddingLeft: 16, paddingRight: 22 },
  q: { fontFamily: F.semibold, fontSize: S.body, lineHeight: 24 },
});
