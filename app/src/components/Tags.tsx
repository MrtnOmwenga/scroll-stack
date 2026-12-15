import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { api, mediaUrl } from "../lib/api";
import { clock } from "../lib/format";
import type { AnswerVideo, CreatorSummary } from "../lib/types";
import { C, F, R, V } from "../theme";
import { Avatar } from "./Avatar";
import { T } from "./T";

// "#video" asks for the answer as a short video; "@name" picks which creator answers (or makes the video).
// "#later" saves a question for the topic's own video; "#now" makes that topic next.

let people: CreatorSummary[] | null = null;
let loading: Promise<CreatorSummary[]> | null = null;
/** Every creator, reviewer and host, loaded once. */
function usePeople() {
  const [list, setList] = useState(people ?? []);
  useEffect(() => {
    if (people) return;
    loading ??= api.personas().then((p) => (people = p)).catch(() => ((loading = null), []));
    loading.then(setList);
  }, []);
  return list;
}

const TAG = /(#(?:video|draw|later|now)\b|@[A-Za-z][\w-]*)/g;

const HASHTAGS: { tag: string; icon: keyof typeof Ionicons.glyphMap; hint: string }[] = [
  { tag: "#video", icon: "videocam", hint: "answer as a short video" },
  { tag: "#draw", icon: "brush", hint: "answer with a picture" },
  { tag: "#later", icon: "bookmark", hint: "save for the topic's video" },
  { tag: "#now", icon: "flash", hint: "make that topic next" },
];

/** Text with #tags and @names highlighted. */
export function TagText({ text, color = C.text, tagColor = C.accent }: { text: string; color?: string; tagColor?: string }) {
  const parts = text.split(TAG);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? <T key={i} style={{ color: tagColor, fontFamily: F.bold }}>{p}</T> : <T key={i} style={{ color }}>{p}</T>,
      )}
    </>
  );
}

/** Suggestions above the keyboard while the last word typed starts with # or @. Tapping one completes it. */
export function TagSuggestions({ text, onChange }: { text: string; onChange: (t: string) => void }) {
  const list = usePeople();
  const m = text.match(/(^|\s)([#@])([\w-]*)$/);
  if (!m) return null;
  const [, , sign, typed] = m;
  const q = typed.toLowerCase();
  const pick = (tag: string) => onChange(text.slice(0, text.length - typed.length - 1) + tag + " ");
  if (sign === "#") {
    const tags = HASHTAGS.filter((h) => h.tag.slice(1).startsWith(q));
    if (!tags.length) return null;
    return (
      <ScrollView horizontal style={styles.bar} contentContainerStyle={styles.barRow} keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false}>
        {tags.map((h) => (
          <Pressable key={h.tag} style={styles.chip} onPress={() => pick(h.tag)}>
            <Ionicons name={h.icon} size={15} color={C.accent} />
            <T style={styles.chipText}>{h.tag}</T>
            <T style={styles.hint}>{h.hint}</T>
          </Pressable>
        ))}
      </ScrollView>
    );
  }
  // reviewers first: they make the videos
  const rank = (p: CreatorSummary) => (p.role === "reviewer" ? 0 : p.role === "creator" ? 1 : 2);
  const hits = list.filter((p) => p.name.toLowerCase().startsWith(q) || p.id.startsWith(q)).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  if (!hits.length) return null;
  return (
    <ScrollView horizontal style={styles.bar} contentContainerStyle={styles.barRow} keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false}>
      {hits.map((p) => (
        <Pressable key={p.id} style={styles.chip} onPress={() => pick(`@${p.name.toLowerCase()}`)}>
          <Avatar name={p.name} color={p.color} url={p.avatar_url} size={22} />
          <T style={styles.chipText}>{p.name}</T>
          <T style={styles.hint}>{p.role === "reviewer" ? "can make videos" : p.role === "creator" ? "creator" : "host"}</T>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** A reply that is a video: its thumbnail, title and length. */
export function VideoReply({ video, onPlay }: { video: AnswerVideo; onPlay: (id: number) => void }) {
  return (
    <Pressable style={styles.card} onPress={() => onPlay(video.id)}>
      <View style={styles.thumb}>
        <Image source={{ uri: mediaUrl(video.thumb) }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        <Ionicons name="play" size={26} color={V.fg} />
        <T style={styles.dur}>{clock(video.duration_s ?? 0)}</T>
      </View>
      <T style={styles.cardTitle} numberOfLines={3}>{video.title}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // a fixed height that never shrinks: in a chat the keyboard squeezes the column, and a shrinkable bar came out
  // as empty slivers with the chips' text cut off
  bar: { flexGrow: 0, flexShrink: 0, height: 52, borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.line },
  // the row fills the bar's height so the chips sit in its vertical middle
  barRow: { gap: 8, paddingHorizontal: 12, alignItems: "center", minHeight: 52 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.raised, borderRadius: R.pill, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { color: C.text, fontFamily: F.semibold, fontSize: 14 },
  hint: { color: C.muted, fontSize: 12 },
  card: { flexDirection: "row", gap: 10, marginTop: 8, backgroundColor: C.raised, borderRadius: R.md, padding: 8, alignItems: "center", maxWidth: 300 },
  thumb: { width: 54, height: 96, borderRadius: R.sm, overflow: "hidden", backgroundColor: C.surface, alignItems: "center", justifyContent: "center" },
  dur: { position: "absolute", bottom: 3, right: 4, fontFamily: F.monoBold, fontSize: 10, color: V.fg },
  cardTitle: { flex: 1, color: C.text, fontFamily: F.semibold, fontSize: 14, lineHeight: 19 },
});
