import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { FlatList, Image, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { Avatar } from "../components/Avatar";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { T } from "../components/T";
import { api, mediaUrl } from "../lib/api";
import { clock } from "../lib/format";
import type { Profile, VideoItem } from "../lib/types";
import { C, F, R } from "../theme";

type Props = {
  id: string;
  top: number;
  lastWatched?: number | null;
  onBack: () => void;
  onPlay: (videos: VideoItem[], index: number) => void;
  onMessage: (p: { id: string; name: string; handle: string; color: string; avatar_url: string | null }) => void;
};

/** A creator's page, laid out like TikTok's: name and stats, Message, bio, then a 3-column grid of videos. */
export function ProfileScreen({ id, top, lastWatched, onBack, onPlay, onMessage }: Props) {
  const [p, setP] = useState<Profile | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<"videos" | "topics">("videos");
  const { width } = useWindowDimensions();
  useEffect(() => {
    api.persona(id).then(setP).catch(() => setFailed(true));
  }, [id]);

  const bar = (
    <View style={[styles.bar, { paddingTop: top }]}>
      <Pressable onPress={onBack} hitSlop={12}><Ionicons name="arrow-back" size={26} color={C.text} /></Pressable>
    </View>
  );
  if (!p)
    return (
      <View style={styles.screen}>
        {bar}
        {failed ? <EmptyState title="Can't reach your PC" text="This page loads from the server." /> : <EmptyState loading title="" />}
      </View>
    );

  const role = p.style === "review" ? "Reviewer" : p.style === "bite" ? "Bites host" : "Creator";
  const tile = (width - 4) / 3;
  const head = (
    <View style={styles.head}>
      <View style={styles.headRow}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <T v="display" numberOfLines={2}>{p.name}</T>
          <T v="meta" style={{ marginTop: 2 }}>{p.handle} · {role}</T>
          <View style={styles.stats}>
            <Stat n={p.stats.videos} label="Videos" />
            <Stat n={p.stats.watched} label="Watched" />
            <Stat n={p.stats.topics} label="Topics" />
          </View>
        </View>
        <Avatar name={p.name} color={p.color} url={p.avatar_url} size={96} ring />
      </View>
      <View style={styles.actions}>
        <Button label="Message" icon="paper-plane" style={{ flex: 1 }} onPress={() => onMessage(p)} />
        <Button label="Topics" kind="secondary" style={{ flex: 1 }} onPress={() => setTab("topics")} />
      </View>
      <T v="body" style={{ marginTop: 14 }}>{p.tagline}</T>
      {p.signature ? <T v="small" style={{ marginTop: 4 }}>“{p.signature}”</T> : null}
      <T v="meta" style={{ marginTop: 8 }}>AI {role.toLowerCase()} · {p.topics.map((t) => t.split(":")[0]).join(" · ") || "reviews across your topics"}</T>
      <View style={styles.tabs}>
        <TabIcon icon="grid" on={tab === "videos"} onPress={() => setTab("videos")} />
        <TabIcon icon="git-network" on={tab === "topics"} onPress={() => setTab("topics")} />
      </View>
    </View>
  );

  if (tab === "topics") {
    const concepts = [...new Map(p.videos.map((v) => [v.concept_id, v])).values()];
    return (
      <View style={styles.screen}>
        {bar}
        {/* a list's column count can't change in place (React Native throws), so each tab gets its own */}
        <FlatList
          key="topics"
          data={concepts}
          keyExtractor={(v) => v.concept_id}
          ListHeaderComponent={head}
          ListEmptyComponent={<T v="small" style={styles.empty}>No topics yet. They appear as your path reaches this creator.</T>}
          renderItem={({ item: v }) => (
            <Pressable style={styles.topic} onPress={() => onPlay(p.videos.filter((x) => x.concept_id === v.concept_id), 0)}>
              <View style={[styles.dot, { backgroundColor: v.watched ? C.good : C.faint }]} />
              <T v="body" style={{ flex: 1 }}>{v.concept}</T>
              <T v="meta">{p.videos.filter((x) => x.concept_id === v.concept_id).length} ▶</T>
            </Pressable>
          )}
        />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      {bar}
      <FlatList
        key="videos"
        data={p.videos}
        numColumns={3}
        keyExtractor={(v) => String(v.id)}
        ListHeaderComponent={head}
        columnWrapperStyle={{ gap: 2 }}
        contentContainerStyle={{ gap: 2, paddingBottom: 30 }}
        ListEmptyComponent={<T v="small" style={styles.empty}>No videos yet. They’ll appear as your path reaches these topics.</T>}
        renderItem={({ item: v, index }) => (
          <Pressable style={{ width: tile, height: tile * (16 / 9), backgroundColor: C.surface }} onPress={() => onPlay(p.videos, index)}>
            {v.thumb ? <Image source={{ uri: mediaUrl(v.thumb) }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
            {v.id === lastWatched ? (
              <View style={styles.justWatched}><Ionicons name="play" size={13} color="#fff" /><T style={styles.tileText}>Just watched</T></View>
            ) : null}
            {!v.watched ? <View style={styles.newTag}><T style={styles.newText}>NEW</T></View> : null}
            {v.type === "review" || v.type === "bite" ? <View style={styles.kindTag}><T style={styles.tileText}>{v.type}</T></View> : null}
            <View style={styles.tileFoot}>
              <Ionicons name={v.watched ? "checkmark-circle" : "play-outline"} size={13} color="#fff" />
              <T style={styles.tileText}>{clock(v.duration_s ?? 0)}</T>
              {v.saved ? <Ionicons name="bookmark" size={12} color={C.save} /> : null}
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <View>
      <T style={{ fontFamily: F.bold, fontSize: 18, color: C.text }}>{n}</T>
      <T v="small">{label}</T>
    </View>
  );
}

function TabIcon({ icon, on, onPress }: { icon: "grid" | "git-network"; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.tab, on && styles.tabOn]} hitSlop={6}>
      <Ionicons name={on ? icon : (`${icon}-outline` as const)} size={22} color={on ? C.text : C.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.ink },
  bar: { paddingHorizontal: 16, paddingBottom: 6, flexDirection: "row" },
  head: { paddingHorizontal: 18, paddingTop: 8 },
  headRow: { flexDirection: "row", alignItems: "center" },
  stats: { flexDirection: "row", gap: 24, marginTop: 14 },
  actions: { flexDirection: "row", gap: 8, marginTop: 18 },
  tabs: { flexDirection: "row", marginTop: 18, marginHorizontal: -18, borderBottomWidth: 1, borderColor: C.line },
  tab: { flex: 1, alignItems: "center", paddingVertical: 10 },
  tabOn: { borderBottomWidth: 2, borderColor: C.text },
  empty: { textAlign: "center", margin: 30 },
  justWatched: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(0,0,0,.55)", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 },
  newTag: { position: "absolute", left: 4, top: 4, backgroundColor: C.accent, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
  newText: { fontFamily: F.monoBold, fontSize: 10, color: C.onAccent },
  kindTag: { position: "absolute", right: 4, top: 4, backgroundColor: "rgba(0,0,0,.6)", borderRadius: 4, paddingHorizontal: 5 },
  tileFoot: { position: "absolute", left: 6, bottom: 5, flexDirection: "row", alignItems: "center", gap: 4 },
  tileText: { fontFamily: F.monoBold, fontSize: 11, color: "#fff" },
  topic: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderColor: C.line },
  dot: { width: 8, height: 8, borderRadius: R.pill },
});
