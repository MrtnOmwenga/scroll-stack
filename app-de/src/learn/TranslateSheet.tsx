// The English for a held German text: the German on top, the English below (from the card if it has one, else the
// tutor translates it once and the PC keeps it).
import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "../components/T";
import { api } from "../lib/api";
import { A, C, R } from "../theme";

const cache = new Map<string, string>();

export function TranslateSheet({ text, onClose }: { text: string | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [en, setEn] = useState<string | "loading" | "failed">("loading");
  useEffect(() => {
    if (!text) return;
    const hit = cache.get(text);
    if (hit) { setEn(hit); return; }
    setEn("loading");
    api.translate(text).then((r) => { cache.set(text, r.en); setEn(r.en); }).catch(() => setEn("failed"));
  }, [text]);
  if (!text) return null;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,.5)", justifyContent: "flex-end" }} onPress={onClose}>
        <Pressable onPress={() => {}} style={{ backgroundColor: C.surface, borderTopLeftRadius: R.lg, borderTopRightRadius: R.lg,
          padding: 20, paddingBottom: 20 + insets.bottom, gap: 12, borderTopWidth: 3, borderColor: A.word.fg }}>
          <T v="meta" color={A.word.fg}>English</T>
          <T v="small">{text}</T>
          {en === "loading" ? (
            <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
              <ActivityIndicator color={A.word.fg} size="small" />
              <T v="small">Translating …</T>
            </View>
          ) : en === "failed" ? (
            <T v="small" color={C.bad}>Couldn&apos;t reach the PC to translate this.</T>
          ) : (
            <T style={{ fontSize: 18, lineHeight: 26 }}>{en}</T>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
