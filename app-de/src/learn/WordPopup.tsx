// The popup for a tapped word: German with der/die/das in its colour, English, the note (plural, verb forms),
// a speaker button, and the lesson it came from. A word that isn't in the list (yet) is explained by the tutor in the
// sentence it was tapped in; it's listed in the daily report so it gets added to wortschatz.md on the laptop.
// Since 29 Dec (design review): no system modal; the app behind blurs softly, the card springs up and the word pops
// in ("the word lifts"); Back closes it (App.tsx).
import { useEffect, useState } from "react";
import { WordPic } from "../components/WordPic";
import { StyleSheet, View } from "react-native";
import Animated, { SlideInDown, SlideOutDown, ZoomIn } from "react-native-reanimated";
import { Tap } from "../components/Tap";
import { Backdrop } from "../lib/blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "../components/T";
import { api } from "../lib/api";
import type { Gloss } from "../lib/types";
import { prefetch } from "../lib/sound";
import { lookup } from "../lib/words";
import { C, F, G, R } from "../theme";
import { SpeakIcon, useSay } from "./cards/common";

export function WordPopup({ word, sentence, onClose }: { word: string | null; sentence: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { state, speak } = useSay();
  const [gloss, setGloss] = useState<Gloss | "loading" | "failed" | null>(null);
  const hits = word ? lookup(word) : [];
  useEffect(() => {
    if (!word) return;
    api.lookup(word, sentence);
    setGloss(null);
    const found = lookup(word);
    if (found.length) prefetch(found[0].de); // make the audio now, so the speaker plays at once
    if (found.length === 0) {
      setGloss("loading");
      api.gloss(word, sentence).then(setGloss).catch(() => setGloss("failed"));
    }
  }, [word, sentence]);
  if (!word) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Backdrop onPress={onClose} />
      <View style={styles.scrim} pointerEvents="box-none">
        <Animated.View entering={SlideInDown.springify().damping(18).stiffness(180)} exiting={SlideOutDown.duration(160)}
          style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
          {hits.length === 0 ? (
            <View style={{ gap: 6 }}>
              {gloss && typeof gloss === "object" ? (
                <>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <Headword de={gloss.de} />
                    <Tap onPress={() => speak(gloss.de)} label="Anhören" size={{ w: 28, h: 28 }}><SpeakIcon state={state} size={22} /></Tap>
                  </View>
                  <T v="body" color={C.muted}>{gloss.en}</T>
                  {gloss.form ? <T v="small">{word}: {gloss.form}</T> : null}
                  {gloss.note ? <T v="small">{gloss.note}</T> : null}
                  <T v="meta" style={{ marginTop: 2 }}>Neu: kommt in deine Wortliste</T>
                </>
              ) : (
                <>
                  <T v="title">{word}</T>
                  <T v="small">{gloss === "loading" ? "Moment, ich schaue nach … (looking it up)" : "Couldn't reach the PC to explain this word."}</T>
                </>
              )}
            </View>
          ) : (
            hits.slice(0, 3).map((w, i) => {
              return (
                <View key={i} style={{ gap: 4, paddingTop: i ? 14 : 0 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <Headword de={w.de} />
                    <Tap onPress={() => speak(w.de)} label="Anhören" size={{ w: 28, h: 28 }}><SpeakIcon state={state} size={22} /></Tap>
                    {w.pic ? <View style={{ marginLeft: "auto" }}><WordPic pic={w.pic} size={56} label={w.en} /></View> : null}
                  </View>
                  <T v="body" color={C.muted}>{w.en}</T>
                  {w.note ? <T v="small" style={{ fontFamily: F.regular }}>{w.note}</T> : null}
                  {w.lesson ? <T v="meta" style={{ marginTop: 2 }}>{w.lesson}</T> : null}
                </View>
              );
            })
          )}
          <T v="meta" color={C.faint} style={{ marginTop: 14 }}>Tipp: hold a word to select it, then translate the sentence or ask about it.</T>
        </Animated.View>
      </View>
    </View>
  );
}

/** The German word, its article in the gender colour. */
function Headword({ de }: { de: string }) {
  const m = /^(der|die|das)\s+(.*)$/.exec(de);
  return (
    <Animated.View entering={ZoomIn.delay(120).springify().damping(12)} style={{ flexShrink: 1 }}>
      <T v="title">
        {m ? <T v="title" color={G[m[1] as keyof typeof G]}>{m[1]} </T> : null}
        {m ? m[2] : de}
      </T>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: "flex-end" },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: R.lg, borderTopRightRadius: R.lg, padding: 20, borderTopWidth: 1, borderColor: C.line },
  speak: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
});
