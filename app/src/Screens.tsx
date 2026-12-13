import { useEffect, useState } from "react";
import { FlatList, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { api, mediaUrl } from "./api";
import type { Notification, VideoItem } from "./types";

const ago = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
};

export function NotificationsScreen({ onOpen, onBack, top }: { onOpen: (n: Notification) => void; onBack?: () => void; top: number }) {
  const [items, setItems] = useState<Notification[]>([]);
  useEffect(() => {
    api.notifications().then((r) => setItems(r.items)).catch(() => {});
  }, []);
  return (
    <View style={[styles.screen, { paddingTop: top }]}>
      <Header title="Inbox" onBack={onBack} />
      <FlatList
        data={items}
        keyExtractor={(n) => String(n.id)}
        ListEmptyComponent={<Text style={styles.empty}>Nothing yet. Ask a question in the comments and the creators will reply here.</Text>}
        renderItem={({ item: n }) => (
          <Pressable style={styles.notif} onPress={() => onOpen(n)}>
            <View style={[styles.dot, { backgroundColor: n.color ?? "#7aa2ff", opacity: n.read_at ? 0.35 : 1 }]} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.notifTitle, !n.read_at && { color: "#fff" }]}>{n.title}</Text>
              {n.body ? <Text style={styles.notifBody} numberOfLines={2}>{n.body}</Text> : null}
            </View>
            <Text style={styles.time}>{ago(n.created_at)}</Text>
          </Pressable>
        )}
      />
    </View>
  );
}

export function CreatorsScreen({ onOpen, onBack, top }: { onOpen: (id: string) => void; onBack?: () => void; top: number }) {
  const [items, setItems] = useState<Awaited<ReturnType<typeof api.personas>>>([]);
  useEffect(() => {
    api.personas().then(setItems).catch(() => {});
  }, []);
  return (
    <View style={[styles.screen, { paddingTop: top }]}>
      <Header title="Creators" onBack={onBack} />
      <FlatList
        data={items}
        keyExtractor={(p) => p.id}
        renderItem={({ item: p }) => (
          <Pressable style={styles.creator} onPress={() => onOpen(p.id)}>
            <View style={[styles.avatar, { backgroundColor: p.color }]}><Text style={styles.avatarText}>{p.name[0]}</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.creatorName}>{p.name} <Text style={styles.handle}>{p.handle}</Text></Text>
              <Text style={styles.tagline} numberOfLines={2}>{p.tagline}</Text>
            </View>
            <Text style={styles.count}>{p.videos}</Text>
          </Pressable>
        )}
      />
    </View>
  );
}

export function ProfileScreen({ id, onPlay, onBack, top }: { id: string; onPlay: (videos: VideoItem[], index: number) => void; onBack: () => void; top: number }) {
  const [p, setP] = useState<Awaited<ReturnType<typeof api.persona>> | null>(null);
  useEffect(() => {
    api.persona(id).then(setP).catch(() => {});
  }, [id]);
  if (!p) return <View style={[styles.screen, { paddingTop: top }]}><Header title="" onBack={onBack} /></View>;
  return (
    <View style={[styles.screen, { paddingTop: top }]}>
      <Header title={p.handle} onBack={onBack} />
      <FlatList
        data={p.videos}
        numColumns={3}
        keyExtractor={(v) => String(v.id)}
        ListHeaderComponent={
          <View style={styles.profileHead}>
            <View style={[styles.bigAvatar, { backgroundColor: p.color }]}><Text style={styles.bigAvatarText}>{p.name[0]}</Text></View>
            <Text style={styles.profileName}>{p.name}</Text>
            <Text style={styles.tagline}>{p.tagline}</Text>
            <Text style={styles.topics}>{p.topics.join(" · ")}</Text>
            <Text style={styles.aiNote}>AI creator · {p.videos.length} videos</Text>
          </View>
        }
        ListEmptyComponent={<Text style={styles.empty}>No videos yet. They'll appear as your path reaches these topics.</Text>}
        renderItem={({ item: v, index }) => (
          <Pressable style={[styles.tile, { borderColor: p.color }]} onPress={() => onPlay(p.videos, index)}>
            {v.thumb ? <Image source={{ uri: mediaUrl(v.thumb) }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
            <Text style={[styles.tileMeta, styles.tileBadge]}>{v.watched ? "✓ watched" : "new"}{v.liked ? " · ♥" : ""}{v.saved ? " · ★" : ""}</Text>
            <View style={styles.tileFoot}>
              <Text style={styles.tileTitle} numberOfLines={3}>{v.title}</Text>
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

function Header({ title, onBack }: { title: string; onBack?: () => void }) {
  return (
    <View style={styles.header}>
      {onBack ? <Pressable onPress={onBack} hitSlop={12}><Text style={styles.back}>‹</Text></Pressable> : <View style={{ width: 24 }} />}
      <Text style={styles.headerTitle}>{title}</Text>
      <View style={{ width: 24 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#0b0d14" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 10 },
  back: { color: "#fff", fontSize: 34, lineHeight: 34 },
  headerTitle: { color: "#fff", fontWeight: "800", fontSize: 17 },
  empty: { color: "#6f7690", textAlign: "center", margin: 30, lineHeight: 20 },
  notif: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderColor: "#161b29" },
  dot: { width: 12, height: 12, borderRadius: 6 },
  notifTitle: { color: "#9aa1b5", fontWeight: "800" },
  notifBody: { color: "#c9cee0", marginTop: 2, fontSize: 13 },
  time: { color: "#6f7690", fontSize: 12 },
  creator: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  avatar: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  avatarText: { fontWeight: "900", fontSize: 20, color: "#0b0d14" },
  creatorName: { color: "#fff", fontWeight: "800", fontSize: 16 },
  handle: { color: "#9aa1b5", fontWeight: "400", fontSize: 13 },
  tagline: { color: "#c9cee0", fontSize: 13, marginTop: 2, textAlign: "left" },
  count: { color: "#6f7690" },
  profileHead: { alignItems: "center", padding: 18, gap: 4 },
  bigAvatar: { width: 86, height: 86, borderRadius: 43, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  bigAvatarText: { fontWeight: "900", fontSize: 40, color: "#0b0d14" },
  profileName: { color: "#fff", fontWeight: "900", fontSize: 22 },
  topics: { color: "#9aa1b5", fontSize: 12, marginTop: 6, textAlign: "center" },
  aiNote: { color: "#6f7690", fontSize: 11, marginTop: 4 },
  tile: { flex: 1 / 3, aspectRatio: 9 / 16, margin: 2, backgroundColor: "#141826", borderTopWidth: 3, justifyContent: "space-between", overflow: "hidden" },
  tileBadge: { alignSelf: "flex-start", margin: 6, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, backgroundColor: "rgba(0,0,0,.6)", color: "#fff" },
  tileFoot: { backgroundColor: "rgba(8,10,16,.78)", padding: 6 },
  tileTitle: { color: "#fff", fontWeight: "700", fontSize: 12 },
  tileMeta: { color: "#9aa1b5", fontSize: 10 },
});
