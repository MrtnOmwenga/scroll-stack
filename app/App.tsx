import { useCallback, useEffect, useState } from "react";
import { AppState, BackHandler, Pressable, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "./src/api";
import { Feed } from "./src/Feed";
import { cachedFeed, flush, saveFeed } from "./src/offline";
import { onNotificationTap, registerForPush } from "./src/push";
import { Comments } from "./src/Comments";
import { CreatorsScreen, NotificationsScreen, ProfileScreen } from "./src/Screens";
import { SERVER } from "./src/config";
import type { FeedItem, Notification, VideoItem } from "./src/types";

type Screen =
  | { name: "feed" }
  | { name: "inbox" }
  | { name: "creators" }
  | { name: "profile"; id: string }
  | { name: "player"; items: FeedItem[]; index: number };

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Main />
    </SafeAreaProvider>
  );
}

function Main() {
  const insets = useSafeAreaInsets();
  const [stack, setStack] = useState<Screen[]>([{ name: "feed" }]);
  const screen = stack[stack.length - 1];
  const push = (s: Screen) => setStack((st) => [...st, s]);
  const pop = () => setStack((st) => (st.length > 1 ? st.slice(0, -1) : st));

  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [unread, setUnread] = useState(0);
  const [comments, setComments] = useState<{ video: VideoItem; highlight?: number | null } | null>(null);

  const loadFeed = useCallback(async (append = false) => {
    try {
      const r = await api.feed();
      setError(null);
      saveFeed(r.items);
      flush();
      setFeed((cur) => {
        if (!append) return r.items;
        const have = new Set(cur.map((i) => `${i.kind}-${i.id}`));
        return [...cur, ...r.items.filter((i) => !have.has(`${i.kind}-${i.id}`))];
      });
    } catch (e) {
      setError(String(e));
      // no connection: fall back to the last feed, limited to videos already on the phone
      if (!append) {
        const cached = await cachedFeed();
        setFeed((cur) => (cur.length ? cur : cached));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const loadUnread = useCallback(() => api.notifications().then((r) => setUnread(r.unread)).catch(() => {}), []);

  useEffect(() => {
    loadFeed();
    loadUnread();
    const t = setInterval(loadUnread, 30000);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") { loadFeed(true); loadUnread(); }
    });
    return () => { clearInterval(t); sub.remove(); };
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (comments) { setComments(null); return true; }
      if (stack.length > 1) { pop(); return true; }
      return false;
    });
    return () => sub.remove();
  }, [stack.length, comments]);

  // keep like/save/comment counts in sync wherever a video appears
  const updateVideo = useCallback((v: VideoItem) => {
    const patch = (items: FeedItem[]) => items.map((i) => (i.kind === "video" && i.id === v.id ? { ...i, ...v } : i));
    setFeed(patch);
    setStack((st) => st.map((s) => (s.name === "player" ? { ...s, items: patch(s.items) } : s)));
    setComments((c) => (c && c.video.id === v.id ? { ...c, video: { ...c.video, ...v } } : c));
  }, []);

  const openNotification = async (n: Notification) => {
    api.read(n.id).catch(() => {});
    loadUnread();
    if (!n.video_id) return;
    try {
      const v = await api.video(n.video_id);
      push({ name: "player", items: [v], index: 0 });
      setComments({ video: v, highlight: n.comment_id });
    } catch {}
  };

  // phone notifications: register this device, and open the video when one is tapped
  useEffect(() => {
    registerForPush().catch(() => {});
    return onNotificationTap((n) => openNotification(n as Notification));
  }, []);

  const openComments = useCallback((v: VideoItem) => setComments({ video: v }), []);
  const openPersona = useCallback((id: string) => push({ name: "profile", id }), []);

  return (
    <View style={styles.root}>
      {/* main feed stays mounted so the scroll position survives navigation */}
      <Feed
        items={feed}
        topInset={insets.top}
        bottomInset={insets.bottom}
        visible={screen.name === "feed" && !comments}
        onOpenComments={openComments}
        onOpenPersona={openPersona}
        onChange={updateVideo}
        onNearEnd={() => loadFeed(true)}
        footer={
          <View style={{ alignItems: "center", gap: 14 }}>
            <Text style={styles.caughtIcon}>✓</Text>
            <Text style={styles.emptyTitle}>You're caught up</Text>
            <Text style={styles.emptyText}>
              {error ? "Can't reach your PC right now. Videos already on your phone are above." : "New videos are being made for you. Check back in a few minutes."}
            </Text>
            <Pressable onPress={() => loadFeed(true)} style={styles.retry}><Text style={styles.retryText}>Check for new videos</Text></Pressable>
          </View>
        }
        empty={
          <View style={{ alignItems: "center", gap: 14 }}>
            <Text style={styles.emptyTitle}>{loading ? "Loading…" : error ? "Can't reach your PC" : "You're all caught up"}</Text>
            <Text style={styles.emptyText}>
              {error
                ? `Check Tailscale is on and the server is running at ${SERVER}.`
                : "New videos are being made for you. Pull back in a few minutes."}
            </Text>
            <Pressable onPress={() => { setLoading(true); loadFeed(); }} style={styles.retry}><Text style={styles.retryText}>Retry</Text></Pressable>
          </View>
        }
      />

      {screen.name === "feed" ? (
        <View style={[styles.topBar, { top: insets.top + 6 }]} pointerEvents="box-none">
          <Pressable onPress={() => push({ name: "creators" })} hitSlop={10}><Ionicons name="people-outline" size={26} color="#fff" /></Pressable>
          <View style={{ alignItems: "center" }}>
            <Text style={styles.topTitle}>{error && feed.length ? "Offline · saved videos" : "For You"}</Text>
            <View style={styles.tabLine} />
          </View>
          <Pressable onPress={() => push({ name: "inbox" })} hitSlop={10}>
            <Ionicons name="notifications-outline" size={26} color="#fff" />
            {unread ? <View style={styles.badge}><Text style={styles.badgeText}>{unread > 9 ? "9+" : unread}</Text></View> : null}
          </Pressable>
        </View>
      ) : null}

      {stack.slice(1).map((s, i) => {
        const isTop = i === stack.length - 2;
        const layer = { ...StyleSheet.absoluteFill, display: isTop ? ("flex" as const) : ("none" as const) };
        if (s.name === "inbox") return <View key={i} style={layer}><NotificationsScreen top={insets.top} onBack={pop} onOpen={openNotification} /></View>;
        if (s.name === "creators") return <View key={i} style={layer}><CreatorsScreen top={insets.top} onBack={pop} onOpen={openPersona} /></View>;
        if (s.name === "profile")
          return (
            <View key={i} style={layer}>
              <ProfileScreen top={insets.top} id={s.id} onBack={pop} onPlay={(videos, index) => push({ name: "player", items: videos, index })} />
            </View>
          );
        if (s.name === "player")
          return (
            <View key={i} style={[layer, { backgroundColor: "#000" }]}>
              <Feed
                items={s.items}
                startIndex={s.index}
                topInset={insets.top}
                bottomInset={insets.bottom}
                visible={isTop && !comments}
                onOpenComments={openComments}
                onOpenPersona={openPersona}
                onChange={updateVideo}
              />
              <Pressable style={[styles.close, { top: insets.top + 8 }]} onPress={pop} hitSlop={12}><Ionicons name="chevron-back" size={30} color="#fff" /></Pressable>
            </View>
          );
        return null;
      })}

      <Comments
        video={comments?.video ?? null}
        highlight={comments?.highlight}
        onClose={() => setComments(null)}
        onCount={(n) => comments && comments.video.comments !== n && updateVideo({ ...comments.video, comments: n })}
      />
    </View>
  );
}

const shadow = { textShadowColor: "rgba(0,0,0,.8)", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } };
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0b0d14" },
  topBar: { position: "absolute", left: 16, right: 16, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  topTitle: { color: "#fff", fontWeight: "800", fontSize: 17, ...shadow },
  tabLine: { width: 28, height: 3, borderRadius: 2, backgroundColor: "#fff", marginTop: 5 },
  topIcon: { fontSize: 22, color: "#fff", ...shadow },
  badge: { position: "absolute", right: -8, top: -6, backgroundColor: "#ff4d6d", borderRadius: 9, minWidth: 18, height: 18, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  close: { position: "absolute", left: 16 },
  caughtIcon: { color: "#7aa2ff", fontSize: 48, fontWeight: "900" },
  emptyTitle: { color: "#fff", fontSize: 20, fontWeight: "800" },
  emptyText: { color: "#9aa1b5", textAlign: "center", lineHeight: 21 },
  retry: { backgroundColor: "#7aa2ff", borderRadius: 10, paddingHorizontal: 20, paddingVertical: 10 },
  retryText: { color: "#0b0f1a", fontWeight: "800" },
});
