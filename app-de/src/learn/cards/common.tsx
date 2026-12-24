import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { T } from "../../components/T";
import { play, stop } from "../../lib/sound";
import type { Served } from "../../lib/types";
import { C, F, R } from "../../theme";
import { DeText } from "../DeText";

export type Answer = (correct: boolean, given?: string, note?: string) => void;
export type CardProps<K extends Served["type"]> = { card: Extract<Served, { type: K }>; done: boolean; onAnswer: Answer };

/** Answer buttons. After choosing, the right one turns green and a wrong choice red. */
export function Choices({ options, answer, done, onAnswer }: { options: string[]; answer: number; done: boolean; onAnswer: Answer }) {
  const [chosen, setChosen] = useState<number | null>(null);
  return (
    <View style={{ gap: 10 }}>
      {options.map((o, i) => {
        const showRight = done && i === answer;
        const showWrong = done && chosen === i && i !== answer;
        return (
          <Pressable
            key={i}
            disabled={done}
            onPress={() => { setChosen(i); onAnswer(i === answer, o); }}
            style={({ pressed }) => [styles.choice,
              showRight && { borderColor: C.good, backgroundColor: C.goodSoft },
              showWrong && { borderColor: C.bad, backgroundColor: C.badSoft },
              pressed && { opacity: 0.7 }]}
          >
            <DeText>{o}</DeText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A one-line answer box with a check button (Enter also checks). */
export function AnswerInput({ done, onSubmit, placeholder, multiline }: { done: boolean; onSubmit: (s: string) => void; placeholder?: string; multiline?: boolean }) {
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
        submitBehavior={multiline ? "submit" : "blurAndSubmit"}
        onSubmitEditing={go}
        returnKeyType="done"
        style={[styles.input, multiline && { minHeight: 70, textAlignVertical: "top" }]}
      />
      {!done ? (
        <Pressable onPress={go} disabled={!v.trim()} style={[styles.check, !v.trim() && { opacity: 0.4 }]}>
          <T style={{ fontFamily: F.bold, color: C.onAccent }}>Prüfen</T>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Play button for audio: a whole file or a stretch of one; long-press plays it slower (0.8×). */
export function PlayButton({ audio, start, end, label = "Anhören" }: { audio: string; start?: number; end?: number; label?: string }) {
  const [playing, setPlaying] = useState(false);
  const go = (rate: number) => {
    if (playing) { stop(); return; }
    play(audio, { start, end, rate, onChange: setPlaying }).catch(() => setPlaying(false));
  };
  return (
    <Pressable onPress={() => go(1)} onLongPress={() => go(0.8)} style={({ pressed }) => [styles.play, pressed && { opacity: 0.7 }]}>
      <Ionicons name={playing ? "stop" : "play"} size={22} color={C.onAccent} />
      <View>
        <T style={{ fontFamily: F.bold, color: C.onAccent }}>{playing ? "Stopp" : label}</T>
        <T style={{ fontFamily: F.mono, fontSize: 10, color: C.onAccent, opacity: 0.7 }}>lang drücken = langsamer</T>
      </View>
    </Pressable>
  );
}

/** "Show the English" under a German text. */
export function EnToggle({ en }: { en?: string }) {
  const [open, setOpen] = useState(false);
  if (!en) return null;
  return open ? (
    <Pressable onPress={() => setOpen(false)}><T v="small" style={{ fontStyle: "italic" }}>{en}</T></Pressable>
  ) : (
    <Pressable onPress={() => setOpen(true)} hitSlop={8}><T v="meta" color={C.faint}>EN anzeigen</T></Pressable>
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
