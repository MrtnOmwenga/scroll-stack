// The situation a round is set in, pinned above its cards (like the picture and intro text of a book section).
// Collapsed it shows the title and the first line; tap to read it all, with audio when there is some. A scene with audio
// starts with its text hidden (listen first, then read).
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Picture } from "../components/Picture";
import { T } from "../components/T";
import type { Scene } from "../lib/types";
import { C, R } from "../theme";
import { EnToggle, PlayButton } from "./cards/common";
import { DeText } from "./DeText";

export function SceneHeader({ scene }: { scene: Scene }) {
  const [open, setOpen] = useState(true);
  // with audio, listen first: the text waits behind a tap (it printed the answer to "Was sagt Jesse?" right above the
  // question: his report, 28 Dec)
  const [text, setText] = useState(!scene.audio);
  const body = scene.lines?.length ? scene.lines.map((l) => `${l.speaker}: ${l.text}`).join("\n") : scene.text ?? "";
  return (
    <View style={{ marginHorizontal: 16, marginTop: 10, borderRadius: R.md, backgroundColor: C.surface, borderLeftWidth: 3, borderColor: C.accent }}>
      <Pressable onPress={() => setOpen(!open)} style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 12 }}>
        <Ionicons name="location-outline" size={16} color={C.accent} />
        <T v="heading" style={{ flex: 1 }} numberOfLines={1}>{scene.title}</T>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={C.muted} />
      </Pressable>
      {open ? (
        <ScrollView style={{ maxHeight: scene.image ? 340 : 220 }} contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 12, gap: 10 }} nestedScrollEnabled>
          {scene.image ? <Picture path={scene.image} alt={scene.imageAlt} maxHeight={170} /> : null}
          {scene.audio ? <PlayButton audio={scene.audio} start={scene.start} end={scene.end} /> : null}
          {!text ? (
            <Pressable onPress={() => setText(true)} hitSlop={6} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Ionicons name="eye-outline" size={16} color={C.muted} />
              <T v="meta" color={C.muted}>Text zeigen · show the text (listen first)</T>
            </Pressable>
          ) : scene.lines?.length ? (
            scene.lines.map((l, i) => (
              <View key={i} style={{ flexDirection: "row", gap: 6 }}>
                <T v="meta" color={C.accent} style={{ paddingTop: 3 }}>{l.speaker}:</T>
                <View style={{ flex: 1 }}><DeText>{l.text}</DeText></View>
              </View>
            ))
          ) : body ? <DeText>{body}</DeText> : null}
          {text ? <EnToggle en={scene.en} /> : null}
        </ScrollView>
      ) : null}
    </View>
  );
}
