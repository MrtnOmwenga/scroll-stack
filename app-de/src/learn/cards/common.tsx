import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from "react-native";
import { T } from "../../components/T";
import { play, say, stop, type PlayState } from "../../lib/sound";
import type { Served } from "../../lib/types";
import { C, F, R } from "../../theme";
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
          <Pressable
            key={i}
            disabled={done}
            onPress={() => setChosen(i)}
            style={({ pressed }) => [styles.choice, { flexDirection: "row", alignItems: "center", gap: 12 },
              picked && { borderColor: C.accent, borderWidth: 2 },
              showRight && { borderColor: C.good, backgroundColor: C.goodSoft },
              showWrong && { borderColor: C.bad, backgroundColor: C.badSoft },
              pressed && { opacity: 0.7 }]}
          >
            <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: "center", justifyContent: "center",
              borderColor: picked ? C.accent : showRight ? C.good : showWrong ? C.bad : C.faint }}>
              {picked || showRight || showWrong ? <View style={{ width: 10, height: 10, borderRadius: 5,
                backgroundColor: picked ? C.accent : showRight ? C.good : C.bad }} /> : null}
            </View>
            <View style={{ flex: 1 }}><DeText inline>{o}</DeText></View>
          </Pressable>
        );
      })}
      {!done ? (
        <Pressable onPress={() => chosen !== null && onAnswer(chosen === answer, options[chosen])} disabled={chosen === null}
          style={[styles.check, chosen === null && { opacity: 0.4 }]}>
          <T style={{ fontFamily: F.bold, color: C.onAccent }}>Prüfen <T style={{ fontSize: 12, color: C.onAccent }}>· check</T></T>
        </Pressable>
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
        <Pressable onPress={go} disabled={!v.trim()} style={[styles.check, !v.trim() && { opacity: 0.4 }]}>
          <T style={{ fontFamily: F.bold, color: C.onAccent }}>Prüfen <T style={{ fontSize: 12, color: C.onAccent }}>· check</T></T>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Play button for audio: a whole file or a stretch of one; long-press plays it slower (0.8×). */
export function PlayButton({ audio, start, end, label = "Anhören" }: { audio: string; start?: number; end?: number; label?: string }) {
  const [state, setState] = useState<PlayState>("idle");
  const go = (rate: number) => {
    if (state !== "idle") { stop(); return; }
    play(audio, { start, end, rate, onChange: setState }).catch(() => setState("idle"));
  };
  return (
    <Pressable onPress={() => go(1)} onLongPress={() => go(0.8)} style={({ pressed }) => [styles.play, pressed && { opacity: 0.7 }]}>
      {state === "loading" ? <ActivityIndicator size="small" color={C.onAccent} style={{ width: 22 }} />
        : <Ionicons name={state === "playing" ? "stop" : "play"} size={22} color={C.onAccent} />}
      <View>
        <T style={{ fontFamily: F.bold, color: C.onAccent }}>{state === "loading" ? "Lädt … (loading)" : state === "playing" ? "Stopp" : label}</T>
        <T style={{ fontFamily: F.mono, fontSize: 10, color: C.onAccent, opacity: 0.7 }}>lang drücken = langsamer</T>
      </View>
    </Pressable>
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
export function EnToggle({ en }: { en?: string }) {
  const [open, setOpen] = useState(false);
  if (!en) return null;
  return open ? (
    <Pressable onPress={() => setOpen(false)}><T v="small" style={{ fontStyle: "italic" }}>{en}</T></Pressable>
  ) : (
    <Pressable onPress={() => setOpen(true)} hitSlop={8}><T v="meta" color={C.faint}>EN anzeigen · show English</T></Pressable>
  );
}

export const styles = StyleSheet.create({
  choice: { borderWidth: 1, borderColor: C.line, backgroundColor: C.surface, borderRadius: R.md, paddingVertical: 13, paddingHorizontal: 16 },
  input: { borderWidth: 1, borderColor: C.line, backgroundColor: C.raised, borderRadius: R.md, paddingHorizontal: 14, paddingVertical: 12,
    color: C.text, fontFamily: F.regular, fontSize: 17 },
  check: { height: 46, borderRadius: R.md, backgroundColor: C.accent, alignItems: "center", justifyContent: "center" },
  play: { flexDirection: "row", alignItems: "center", gap: 12, alignSelf: "flex-start", backgroundColor: C.accent, borderRadius: R.pill,
    paddingVertical: 10, paddingLeft: 16, paddingRight: 22 },
  q: { fontFamily: F.semibold, fontSize: 19, lineHeight: 26 },
});
