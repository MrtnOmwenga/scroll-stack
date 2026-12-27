// A picture from the course (scene photos, book drawings, word pictures), served from the PC's media folder.
// It keeps the picture's own shape (up to maxHeight), shows a spinner while loading, and opens full screen on tap.
// Pictures only appear where they carry meaning: never decoration, never on the question side of a recall card.
import { useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, View } from "react-native";
import { mediaUrl } from "../lib/api";
import { C, R } from "../theme";
import { T } from "./T";

export function Picture({ path, alt, maxHeight = 220 }: { path: string; alt?: string; maxHeight?: number }) {
  const [ratio, setRatio] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [full, setFull] = useState(false);
  const uri = mediaUrl(path);
  if (failed) return null; // a missing picture is never worth an error on a learning card
  return (
    <>
      <Pressable
        onPress={() => setFull(true)}
        accessibilityRole="imagebutton"
        accessibilityLabel={alt ?? "Bild"}
        accessibilityHint="Opens the picture full screen"
        style={{ width: "100%", maxHeight, aspectRatio: ratio ?? 4 / 3, borderRadius: R.md, overflow: "hidden",
          backgroundColor: C.surface, alignItems: "center", justifyContent: "center" }}
      >
        <Image
          source={{ uri }}
          style={{ width: "100%", height: "100%" }}
          resizeMode="contain"
          onLoad={(e) => {
            const { width, height } = e.nativeEvent.source;
            if (width && height) setRatio(width / height);
          }}
          onError={() => setFailed(true)}
        />
        {ratio === null ? <ActivityIndicator style={{ position: "absolute" }} color={C.accent} /> : null}
      </Pressable>
      <Modal visible={full} transparent animationType="fade" onRequestClose={() => setFull(false)}>
        <Pressable onPress={() => setFull(false)} accessibilityLabel="Schließen · close"
          style={{ flex: 1, backgroundColor: "rgba(5,7,15,0.94)", justifyContent: "center", padding: 12, gap: 12 }}>
          <Image source={{ uri }} style={{ width: "100%", height: "80%" }} resizeMode="contain" />
          {alt ? <View style={{ paddingHorizontal: 8 }}><T v="small" color={C.muted} style={{ textAlign: "center" }}>{alt}</T></View> : null}
        </Pressable>
      </Modal>
    </>
  );
}
