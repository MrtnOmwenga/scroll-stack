// Lesen & Hören: where easy reading and listening will live (his request, 27 Dec: replaces the Fragen tab, now that
// every talk with the tutor is in the one chat). Coming soon: scenes on request to talk about (his idea, 27 Dec;
// works in the chat already), stories at his level, translation practice, simple conversations. The research behind it: lots of easy, understandable input next to the course (Krashen; extensive
// reading and listening).
import { Ionicons } from "@expo/vector-icons";
import { ScrollView, View } from "react-native";
import { T } from "../components/T";
import { A, C, F, R } from "../theme";

const PARTS: { icon: keyof typeof Ionicons.glyphMap; title: string; en: string; text: string; color: { bg: string; fg: string } }[] = [
  { icon: "image-outline", title: "Szenen", en: "scenes", text: "Ask for a scene (a matatu, the gym, a market) and talk about it with the tutor. Missing words go in <English>. Already works in the lesson chat: just ask for one.", color: A.review },
  { icon: "book-outline", title: "Geschichten", en: "stories", text: "Short stories with only the words and grammar you know, to read and to listen to.", color: A.next },
  { icon: "swap-horizontal-outline", title: "Übersetzen", en: "translation", text: "Little texts from your life (messages, plans, Jesse at the gym) to put into German.", color: A.word },
  { icon: "chatbubbles-outline", title: "Gespräche", en: "simple conversations", text: "Everyday chats with the tutor in German: at the shop, on the phone, meeting someone new.", color: A.ask },
];

export function LesenScreen() {
  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 40 }}>
      <View style={{ gap: 2 }}>
        <T v="display">Lesen & Hören</T>
        <T v="small">read & listen · kommt bald (coming soon)</T>
      </View>
      {PARTS.map((p) => (
        <View key={p.title} style={{ padding: 16, borderRadius: R.lg, backgroundColor: C.surface, flexDirection: "row", gap: 14, alignItems: "flex-start" }}>
          <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: p.color.bg, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name={p.icon} size={21} color={p.color === A.next ? C.onAccent : p.color.fg} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <T v="heading">{p.title} <T v="small">· {p.en}</T></T>
            <T v="small" color={C.muted}>{p.text}</T>
            <T style={{ fontFamily: F.semibold, fontSize: 12, color: C.faint }}>Bald · soon</T>
          </View>
        </View>
      ))}
      <T v="meta" style={{ textAlign: "center" }}>Questions for the tutor? Ask in the lesson chat (Start → Los geht&apos;s), any time.</T>
    </ScrollView>
  );
}
