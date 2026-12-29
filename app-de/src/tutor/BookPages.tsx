// "Buch S. 80": the book pages of the section, full screen (rendered on the laptop into media/img/book/S<n>.webp, and
// in the offline bundle for the steps it holds). One tab per page; "2×" makes the page twice as wide to read small
// print (scroll sideways and down).
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "../components/T";
import { mediaUrl } from "../lib/api";
import { C, F, R, S } from "../theme";

const RATIO = 1.5; // Motive pages: about 1100 × 1650

export function BookPages({ pages, open, onClose }: { pages: number[]; open: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const n = pages[Math.min(page, pages.length - 1)];
  if (!pages.length) return null;
  const w = width * zoom;
  const uri = mediaUrl(`img/book/S${n}.webp`);
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: C.ink, paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8, paddingVertical: 6 }}>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Schließen · close" style={{ width: 44, height: 44, justifyContent: "center", alignItems: "center" }}>
            <Ionicons name="close" size={26} color={C.muted} />
          </Pressable>
          <View style={{ flex: 1, flexDirection: "row", gap: 6 }}>
            {pages.map((p, i) => (
              <Pressable key={p} onPress={() => setPage(i)} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: R.pill,
                backgroundColor: i === page ? C.accent : C.raised }}>
                <T style={{ fontFamily: F.semibold, fontSize: S.sm, lineHeight: 19, color: i === page ? C.onAccent : C.text }}>S. {p}</T>
              </Pressable>
            ))}
          </View>
          <Pressable onPress={() => setZoom(zoom === 1 ? 2 : 1)} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: R.pill, backgroundColor: C.raised }}>
            <T style={{ fontFamily: F.semibold, fontSize: S.sm, lineHeight: 19 }}>{zoom === 1 ? "2×" : "1×"}</T>
          </Pressable>
        </View>
        {failed[uri] ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
            <T style={{ textAlign: "center" }}>Die Seite ist nicht da (no connection to the PC, and not in the offline pack).</T>
          </View>
        ) : (
          <ScrollView key={`${n}-${zoom}`} contentContainerStyle={{ paddingBottom: 24 }}>
            <ScrollView horizontal scrollEnabled={zoom > 1} showsHorizontalScrollIndicator={false}>
              <View style={{ width: w, height: w * RATIO, backgroundColor: "#fff" }}>
                <Image source={{ uri }} style={{ width: w, height: w * RATIO }} resizeMode="contain"
                  onLoad={() => setLoaded((l) => ({ ...l, [uri]: true }))} onError={() => setFailed((f) => ({ ...f, [uri]: true }))} />
                {!loaded[uri] ? <ActivityIndicator color={C.accent} style={{ position: "absolute", top: 80, alignSelf: "center" }} /> : null}
              </View>
            </ScrollView>
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}
