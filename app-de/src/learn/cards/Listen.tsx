// A listening clip, in the three passes that help weaker listeners most (research, 27 Dec 2026):
//   1. Worum geht's? listen for the gist, no text (with the card's question, if it has one)
//   2. Mit Text: the transcript sentence by sentence; tap a sentence to hear just that one, and while the whole clip
//      plays, the sentence you're hearing lights up (timings from content/timing.yaml, made by tutor/app/timing.py)
//   3. Ohne Text: once more without reading, to hear how much more you catch now
// 0.8× is one switch for all clips. The passes are a path, not a gate: "Weiter" below the card always moves on.
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { T } from "../../components/T";
import { isSlow, play, setSlow, stop, type PlayState } from "../../lib/sound";
import { C, F, R } from "../../theme";
import { DeText } from "../DeText";
import { Choices, EnToggle, styles, type CardProps } from "./common";

type Seg = [number, number, string];

const PASSES = [
  { title: "1 · Worum geht's?", en: "listen for the gist, no text" },
  { title: "2 · Mit Text", en: "read along; tap a sentence to hear it again" },
  { title: "3 · Ohne Text", en: "once more, just listening" },
];

export function ClipCard({ card, done, onAnswer }: CardProps<"clip">) {
  const [pass, setPass] = useState(0);
  const [heard, setHeard] = useState(false); // played at least once in this pass
  const [slow, setSlowState] = useState(isSlow());
  const [state, setState] = useState<PlayState>("idle");
  const [playingSeg, setPlayingSeg] = useState<number | null>(null); // which sentence row was tapped
  const [now, setNow] = useState<number | null>(null); // position while the whole clip plays
  const segs: Seg[] = card.segs ?? [];
  const rate = slow ? 0.8 : 1;
  useEffect(() => () => stop(), []);

  const playAll = () => {
    if (state !== "idle") { stop(); return; }
    if (!card.audio) return;
    setPlayingSeg(null);
    play(card.audio, { start: card.start, end: card.end, rate, onChange: (s) => { setState(s); if (s === "idle") { setNow(null); setHeard(true); } }, onTime: setNow })
      .catch(() => setState("idle"));
  };
  const playSeg = (i: number) => {
    if (!card.audio) return;
    if (playingSeg === i && state !== "idle") { stop(); return; }
    setPlayingSeg(i);
    setNow(null);
    play(card.audio, { start: segs[i][0], end: segs[i][1], rate, onChange: (s) => { setState(s); if (s === "idle") setPlayingSeg(null); } })
      .catch(() => setState("idle"));
  };
  const next = (p: number) => { stop(); setPass(p); setHeard(false); };
  const current = now === null ? -1 : segs.findIndex(([a, b]) => now >= a && now < b);
  const canGoOn = heard || done || !card.audio;

  return (
    <View style={{ gap: 16 }}>
      {/* pass dots + speed */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flexDirection: "row", gap: 6, flex: 1 }}>
          {PASSES.map((_, i) => (
            <Pressable key={i} onPress={() => (i <= pass || canGoOn) && next(i)} hitSlop={8} accessibilityLabel={PASSES[i].title}
              style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i <= pass ? C.accent : C.line }} />
          ))}
        </View>
        <Pressable onPress={() => { setSlow(!slow); setSlowState(!slow); }} accessibilityLabel={slow ? "Normal speed" : "Slower: 0.8 times"}
          style={{ paddingHorizontal: 12, height: 34, borderRadius: R.pill, borderWidth: 1, justifyContent: "center",
            borderColor: slow ? C.accent : C.line, backgroundColor: slow ? C.accent + "22" : "transparent" }}>
          <T style={{ fontFamily: F.semibold, fontSize: 13, color: slow ? C.accent : C.muted }}>{slow ? "0,8×" : "1×"}</T>
        </Pressable>
      </View>
      <View style={{ gap: 2 }}>
        <T v="label">Hören {PASSES[pass].title}</T>
        <T v="small">{PASSES[pass].en}</T>
      </View>

      {card.audio ? (
        <Pressable onPress={playAll} style={({ pressed }) => [styles.play, pressed && { opacity: 0.7 }]}
          accessibilityLabel={state === "playing" && playingSeg === null ? "Stopp" : "Alles anhören · play all"}>
          {state === "loading" && playingSeg === null ? <ActivityIndicator size="small" color={C.onAccent} style={{ width: 22 }} />
            : <Ionicons name={state === "playing" && playingSeg === null ? "stop" : "play"} size={22} color={C.onAccent} />}
          <View>
            <T style={{ fontFamily: F.bold, color: C.onAccent }}>
              {state === "loading" && playingSeg === null ? "Lädt … (loading)" : state === "playing" && playingSeg === null ? "Stopp" : pass === 0 ? "Anhören" : "Nochmal anhören"}
            </T>
            <T style={{ fontFamily: F.mono, fontSize: 10, color: C.onAccent, opacity: 0.7 }}>{pass === 0 ? "play" : "play again"}{slow ? " · 0,8×" : ""}</T>
          </View>
        </Pressable>
      ) : <T v="small">(Audio wird gemacht … lies erst mal mit.)</T>}

      {pass === 0 && card.ask ? (
        <View style={{ gap: 12 }}>
          <DeText style={styles.q}>{card.ask.q}</DeText>
          <Choices options={card.ask.options} answer={card.ask.answer} done={done} onAnswer={onAnswer} />
        </View>
      ) : null}

      {pass === 1 ? (
        <View style={{ gap: 6, padding: 10, borderRadius: R.md, backgroundColor: C.surface }}>
          {segs.length ? segs.map(([, , text], i) => {
            const lit = current === i || playingSeg === i;
            return (
              <View key={i} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start", padding: 6, borderRadius: R.sm,
                backgroundColor: lit ? C.accent + "1F" : "transparent" }}>
                <Pressable onPress={() => playSeg(i)} hitSlop={8} accessibilityLabel={`Satz ${i + 1} anhören`}
                  style={{ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: lit ? C.accent : C.raised }}>
                  {playingSeg === i && state === "loading" ? <ActivityIndicator size="small" color={lit ? C.onAccent : C.accent} />
                    : <Ionicons name={playingSeg === i && state === "playing" ? "stop" : "play"} size={14} color={lit ? C.onAccent : C.accent} />}
                </Pressable>
                <View style={{ flex: 1 }}><DeText style={{ fontSize: 17, lineHeight: 25 }}>{text}</DeText></View>
              </View>
            );
          }) : card.lines?.length && !card.audio?.startsWith("book/")
            ? card.lines.map((l, i) => (
                <View key={i} style={{ flexDirection: "row", gap: 6, padding: 4 }}>
                  <T v="meta" style={{ paddingTop: 3 }}>{l.speaker}:</T>
                  <View style={{ flex: 1 }}><DeText>{l.text}</DeText></View>
                </View>
              ))
            : <View style={{ padding: 4 }}><DeText style={{ fontSize: 17, lineHeight: 26 }}>{card.text}</DeText></View>}
          <View style={{ padding: 4 }}><EnToggle en={card.en} /></View>
        </View>
      ) : null}

      {pass === 2 ? (
        <T v="small">Hörst du jetzt mehr als beim ersten Mal? · Do you catch more than the first time?</T>
      ) : null}

      {/* the way on to the next pass (the card's own Weiter below moves on to the next card at any time) */}
      {pass < 2 ? (
        <Pressable onPress={() => canGoOn && next(pass + 1)} disabled={!canGoOn} hitSlop={6}
          style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, opacity: canGoOn ? 1 : 0.4 }}>
          <T style={{ fontFamily: F.semibold, color: C.accent }}>{pass === 0 ? "Jetzt mit Text · now with the text" : "Ohne Text nochmal · once more, no text"}</T>
          <Ionicons name="arrow-forward" size={16} color={C.accent} />
        </Pressable>
      ) : (
        <Pressable onPress={() => next(1)} hitSlop={6} style={{ alignSelf: "flex-start" }}>
          <T v="meta" color={C.faint}>Text wieder zeigen · show the text again</T>
        </Pressable>
      )}
    </View>
  );
}

