// The popup for a tapped word: German with der/die/das in its colour, English, the note (plural, verb forms),
// a speaker button, and the lesson it came from. A word that isn't in the list (yet) is explained by the tutor in the
// sentence it was tapped in; it's listed in the daily report so it gets added to wortschatz.md on the laptop.
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "../components/T";
import { api } from "../lib/api";
import type { Gloss } from "../lib/types";
import { say } from "../lib/sound";
import { lookup } from "../lib/words";
import { C, F, G, R } from "../theme";

export function WordPopup({ word, sentence, onClose }: { word: string | null; sentence: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [playing, setPlaying] = useState(false);
  const [gloss, setGloss] = useState<Gloss | "loading" | "failed" | null>(null);
  const hits = word ? lookup(word) : [];
  useEffect(() => {
    if (!word) return;
    api.lookup(word);
    setGloss(null);
    if (lookup(word).length === 0) {
      setGloss("loading");
      api.gloss(word, sentence).then(setGloss).catch(() => setGloss("failed"));
    }
  }, [word, sentence]);
  if (!word) return null;
  const speak = (text: string) => say(text, setPlaying).catch(() => setPlaying(false));
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose}>
        <Pressable style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]} onPress={() => {}}>
          {hits.length === 0 ? (
            <View style={{ gap: 6 }}>
              {gloss && typeof gloss === "object" ? (
                <>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <Headword de={gloss.de} />
                    <Pressable onPress={() => speak(gloss.de)} hitSlop={10}>
                      <Ionicons name={playing ? "volume-high" : "volume-medium-outline"} size={22} color={C.accent} />
                    </Pressable>
                  </View>
                  <T v="body" color={C.muted}>{gloss.en}</T>
                  {gloss.form ? <T v="small">{word}: {gloss.form}</T> : null}
                  {gloss.note ? <T v="small">{gloss.note}</T> : null}
                  <T v="meta" style={{ marginTop: 2 }}>Neu: kommt in deine Wortliste</T>
                </>
              ) : (
                <>
                  <T v="title">{word}</T>
                  <T v="small">{gloss === "loading" ? "Moment, ich schaue nach …" : "Couldn't reach the PC to explain this word."}</T>
                </>
              )}
            </View>
          ) : (
            hits.slice(0, 3).map((w, i) => {
              return (
                <View key={i} style={{ gap: 4, paddingTop: i ? 14 : 0 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <Headword de={w.de} />
                    <Pressable onPress={() => speak(w.de)} hitSlop={10}>
                      <Ionicons name={playing ? "volume-high" : "volume-medium-outline"} size={22} color={C.accent} />
                    </Pressable>
                  </View>
                  <T v="body" color={C.muted}>{w.en}</T>
                  {w.note ? <T v="small" style={{ fontFamily: F.regular }}>{w.note}</T> : null}
                  {w.lesson ? <T v="meta" style={{ marginTop: 2 }}>{w.lesson}</T> : null}
                </View>
              );
            })
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** The German word, its article in the gender colour. */
function Headword({ de }: { de: string }) {
  const m = /^(der|die|das)\s+(.*)$/.exec(de);
  return (
    <T v="title" style={{ flexShrink: 1 }}>
      {m ? <T v="title" color={G[m[1] as keyof typeof G]}>{m[1]} </T> : null}
      {m ? m[2] : de}
    </T>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,.5)", justifyContent: "flex-end" },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: R.lg, borderTopRightRadius: R.lg, padding: 20, borderTopWidth: 1, borderColor: C.line },
  speak: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
});
