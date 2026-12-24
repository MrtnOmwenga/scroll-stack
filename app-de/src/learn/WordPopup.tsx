// The popup for a tapped word: German with der/die/das in its colour, English, the note (plural, verb forms),
// a speaker button, and the lesson it came from. Unknown words say so (the tap is still logged for the laptop).
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "../components/T";
import { api } from "../lib/api";
import { say } from "../lib/sound";
import { lookup } from "../lib/words";
import { C, F, G, R } from "../theme";

export function WordPopup({ word, onClose }: { word: string | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [playing, setPlaying] = useState(false);
  const hits = word ? lookup(word) : [];
  useEffect(() => { if (word) api.lookup(word); }, [word]);
  if (!word) return null;
  const speak = (text: string) => say(text, setPlaying).catch(() => setPlaying(false));
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose}>
        <Pressable style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]} onPress={() => {}}>
          {hits.length === 0 ? (
            <View style={{ gap: 6 }}>
              <T v="title">{word}</T>
              <T v="small">Not in your word list yet. I&apos;ve noted it for the next laptop session.</T>
              <Pressable onPress={() => speak(word)} style={styles.speak}>
                <Ionicons name={playing ? "volume-high" : "volume-medium-outline"} size={20} color={C.accent} />
                <T v="small" color={C.accent}>Anhören</T>
              </Pressable>
            </View>
          ) : (
            hits.slice(0, 3).map((w, i) => {
              const m = /^(der|die|das)\s+(.*)$/.exec(w.de);
              return (
                <View key={i} style={{ gap: 4, paddingTop: i ? 14 : 0 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <T v="title" style={{ flexShrink: 1 }}>
                      {m ? <T v="title" color={G[m[1] as keyof typeof G]}>{m[1]} </T> : null}
                      {m ? m[2] : w.de}
                    </T>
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

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,.5)", justifyContent: "flex-end" },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: R.lg, borderTopRightRadius: R.lg, padding: 20, borderTopWidth: 1, borderColor: C.line },
  speak: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
});
