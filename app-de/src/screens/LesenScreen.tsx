// Lesen & Hören (his design, 27 Dec): topics from his life in German. At the top he asks for a topic in a few words
// ("a matatu ride") or lets the tutor pick (an older topic again, or a new one). Below: his topics, most recent first,
// each with four dots (scene · story · translation · role-play) for its current set. Common places come back: a topic
// can get new sets ("Neue Runde") so they're used many times. Opening one starts TopicScreen.
// Writing a topic takes the tutor ~40 s, and needs the PC.
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, TextInput, View } from "react-native";
import { T } from "../components/T";
import { api } from "../lib/api";
import type { Topic, TopicPart, TopicSummary } from "../lib/types";
import { A, C, F, R, S } from "../theme";
import { Typing } from "../tutor/Bubbles";

const PARTS: TopicPart[] = ["scene", "story", "translate", "talk"];
const ago = (s: string) => {
  const d = Math.floor((Date.now() - Date.parse(s)) / 86400_000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};

export function LesenScreen({ active, onOpen }: { active: boolean; onOpen: (t: Topic | string) => void }) {
  const [topics, setTopics] = useState<TopicSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [req, setReq] = useState("");
  const [writing, setWriting] = useState<string | null>(null); // what the tutor is writing

  const load = useCallback(() => {
    setLoading(true);
    api.topics().then((t) => { setTopics(t); setError(null); }).catch(() => setError("Can't reach the PC. Topics need it (the tutor writes them there)."))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { if (active) load(); }, [active, load]);

  const make = async (b: { request?: string; pick?: boolean }) => {
    if (writing) return;
    setWriting(b.request ? `„${b.request}“` : "a topic for you");
    setError(null);
    try {
      const t = await api.newTopic(b);
      setReq("");
      onOpen(t);
    } catch (e) {
      setError(e instanceof Error && e.message.length > 8 ? e.message : "The tutor couldn't write it just now. Try again in a moment.");
    } finally {
      setWriting(null);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={C.accent} />}>
      <View style={{ gap: 2 }}>
        <T v="display">Lesen & Hören</T>
        <T v="small">Scenes from your life, in German: read, listen, translate, talk.</T>
      </View>

      <View style={{ padding: 14, borderRadius: R.lg, backgroundColor: C.surface, gap: 12 }}>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <TextInput value={req} onChangeText={setReq} editable={!writing} placeholder="a matatu ride, the market, a call with Jesse …"
            placeholderTextColor={C.faint} returnKeyType="go" onSubmitEditing={() => req.trim() && make({ request: req.trim() })}
            style={{ flex: 1, height: 46, borderRadius: 23, borderWidth: 1, borderColor: C.line, backgroundColor: C.ink, color: C.text,
              fontFamily: F.regular, fontSize: S.md, lineHeight: 20, paddingHorizontal: 16 }} />
          <Pressable onPress={() => make({ request: req.trim() })} disabled={!req.trim() || !!writing} accessibilityLabel="New topic"
            style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: C.accent, alignItems: "center", justifyContent: "center", opacity: !req.trim() || writing ? 0.4 : 1 }}>
            <Ionicons name="arrow-forward" size={20} color={C.onAccent} />
          </Pressable>
        </View>
        <Pressable onPress={() => make({ pick: true })} disabled={!!writing}
          style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 44, borderRadius: R.md,
            backgroundColor: A.review.bg }, (pressed || writing) && { opacity: 0.7 }]}>
          <Ionicons name="sparkles" size={16} color={A.review.fg} />
          <T style={{ fontFamily: F.semibold, color: A.review.fg }}>Pick one for me</T>
        </Pressable>
        {writing ? (
          <View style={{ gap: 6 }}>
            <Typing />
            <T v="small" color={C.muted}>Writing {writing}: the scene, a story, sentences to translate and a role-play. About 40 seconds.</T>
          </View>
        ) : null}
        {error ? <T v="small" color={C.bad}>{error}</T> : null}
      </View>

      {topics?.length ? <T v="heading">Deine Themen <T v="small">· your topics</T></T> : null}
      {topics === null && !error ? <ActivityIndicator color={C.accent} /> : null}
      {topics && !topics.length && !writing ? (
        <T v="small" color={C.muted}>No topics yet. Ask for one above, or let me pick.</T>
      ) : null}
      {topics?.map((t) => (
        <Pressable key={t.id} onPress={() => onOpen(t.id)} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 14, padding: 14,
          borderRadius: R.lg, backgroundColor: C.surface }, pressed && { opacity: 0.8 }]}>
          <T style={{ fontSize: S.xl, lineHeight: 40 }}>{t.emoji}</T>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="heading" numberOfLines={1}>{t.title}</T>
            <T v="small" color={C.muted} numberOfLines={1}>{t.placeEn} · {ago(t.lastAt ?? t.createdAt)}{t.sets > 1 ? ` · Runde ${t.current + 1}` : ""}</T>
          </View>
          <View style={{ flexDirection: "row", gap: 4 }}>
            {PARTS.map((p) => <View key={p} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.done[p] ? C.accent : C.line }} />)}
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
}
