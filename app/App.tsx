import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, AppState, BackHandler, Easing, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import * as SplashScreen from "expo-splash-screen";
import { useFonts, SpaceGrotesk_400Regular, SpaceGrotesk_500Medium, SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold } from "@expo-google-fonts/space-grotesk";
import { JetBrainsMono_400Regular, JetBrainsMono_700Bold } from "@expo-google-fonts/jetbrains-mono";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "./src/lib/api";
import { Feed } from "./src/feed/Feed";
import { cachedFeed, flush, saveFeed } from "./src/lib/offline";
import { onNotificationTap, registerForPush } from "./src/lib/push";
import { Comments } from "./src/feed/Comments";
import { CreatorsScreen } from "./src/screens/CreatorsScreen";
import { InboxScreen } from "./src/screens/InboxScreen";
import { ProfileScreen } from "./src/screens/ProfileScreen";
import { ChatScreen, ROOM, type ChatPeer } from "./src/screens/ChatScreen";
import { HistoryScreen } from "./src/screens/HistoryScreen";
import { EmptyState } from "./src/components/EmptyState";
import { T } from "./src/components/T";
import { UpdateBanner } from "./src/components/UpdateBanner";
import { C, F, V, shadow } from "./src/theme";
import { SERVER } from "./src/lib/config";
import { WebTab, type WebTabHandle } from "./src/screens/WebTab";
import type { FeedItem, Notification, VideoItem } from "./src/lib/types";

type Tab = "home" | "creators" | "map" | "weekly" | "inbox";
const NAV_H = 52;

type Screen =
  | { name: "feed" }
  | { name: "profile"; id: string }
  | { name: "chat"; peer: ChatPeer }
  | { name: "player"; items: FeedItem[]; index: number }
  | { name: "history" };

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  const [fontsReady] = useFonts({
    SpaceGrotesk_400Regular, SpaceGrotesk_500Medium, SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold,
    JetBrainsMono_400Regular, JetBrainsMono_700Bold,
  });
  useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync().catch(() => {});
  }, [fontsReady]);
  if (!fontsReady) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Main />
    </SafeAreaProvider>
  );
}

/** Pages pushed over the tabs slide in from the right (like TikTok's swipe to a profile). */
function SlideIn({ children, style }: { children: React.ReactNode; style: object }) {
  const { width } = useWindowDimensions();
  const x = useRef(new Animated.Value(width)).current;
  useEffect(() => {
    Animated.timing(x, { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, []);
  return <Animated.View style={[style, { transform: [{ translateX: x }] }]}>{children}</Animated.View>;
}

function Main() {
  const insets = useSafeAreaInsets();
  const [stack, setStack] = useState<Screen[]>([{ name: "feed" }]);
  const screen = stack[stack.length - 1];
  const push = (s: Screen) => setStack((st) => [...st, s]);
  const pop = () => setStack((st) => (st.length > 1 ? st.slice(0, -1) : st));
  const [tab, setTab] = useState<Tab>("home");
  const [visited, setVisited] = useState<Set<Tab>>(new Set(["home"]));
  const mapRef = useRef<WebTabHandle>(null);
  const weeklyRef = useRef<WebTabHandle>(null);
  const lastShown = useRef<Record<string, number>>({});
  const { height: winH } = useWindowDimensions();
  const navH = NAV_H + insets.bottom;
  const openTab = (t: Tab) => {
    // web tabs refresh when you come back after a while (statuses change as you watch)
    const ref = t === "map" ? mapRef : t === "weekly" ? weeklyRef : null;
    if (ref && visited.has(t) && Date.now() - (lastShown.current[t] ?? 0) > 60_000) ref.current?.reload();
    lastShown.current[t] = Date.now();
    setVisited((v) => new Set(v).add(t));
    setTab(t);
    if (t === "inbox") loadUnread();
  };

  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [unread, setUnread] = useState(0);
  const [comments, setComments] = useState<{ video: VideoItem; highlight?: number | null } | null>(null);
  // Quick break (default) or Study: opening the app shouldn't mean signing up for a study session.
  // Back to Quick break after half an hour away (docs/decisions/002-quick-break.md).
  const [mode, setModeState] = useState<"quick" | "study">("quick");
  const modeRef = useRef(mode);
  const awaySince = useRef<number | null>(null);

  const loadFeed = useCallback(async (append = false) => {
    try {
      const r = await api.feed(modeRef.current);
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

  const switchMode = useCallback((m: "quick" | "study") => {
    modeRef.current = m;
    setModeState(m);
    setFeed([]);
    setLoading(true);
    loadFeed();
  }, [loadFeed]);

  const loadUnread = useCallback(() => api.notifications().then((r) => setUnread(r.unread)).catch(() => {}), []);
  // opening comments or a chat reads its notifications on the server, so refresh the badge as they open and close
  useEffect(() => { loadUnread(); }, [comments, stack.length, loadUnread]);

  useEffect(() => {
    loadFeed();
    loadUnread();
    const t = setInterval(loadUnread, 30000);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background") awaySince.current = Date.now();
      if (s !== "active") return;
      const long = awaySince.current != null && Date.now() - awaySince.current > 30 * 60 * 1000;
      awaySince.current = null;
      if (long && modeRef.current !== "quick") switchMode("quick");
      else loadFeed(true);
      loadUnread();
    });
    return () => { clearInterval(t); sub.remove(); };
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (comments) { setComments(null); return true; }
      if (stack.length > 1) { pop(); return true; }
      if (tab !== "home") { setTab("home"); return true; }
      return false;
    });
    return () => sub.remove();
  }, [stack.length, comments, tab]);

  // keep like/save/comment counts in sync wherever a video appears
  const updateVideo = useCallback((v: VideoItem) => {
    const patch = (items: FeedItem[]) => items.map((i) => (i.kind === "video" && i.id === v.id ? { ...i, ...v } : i));
    setFeed(patch);
    setStack((st) => st.map((s) => (s.name === "player" ? { ...s, items: patch(s.items) } : s)));
    setComments((c) => (c && c.video.id === v.id ? { ...c, video: { ...c.video, ...v } } : c));
  }, []);

  const openNotification = async (n: Pick<Notification, "id" | "video_id" | "comment_id" | "persona_id"> & { kind?: string }) => {
    api.read(n.id).catch(() => {});
    loadUnread();
    if (n.kind === "room" || n.persona_id === ROOM.id) {
      push({ name: "chat", peer: ROOM });
      return;
    }
    if (n.persona_id) {
      // a creator answered a direct message
      try {
        const p = await api.persona(n.persona_id);
        push({ name: "chat", peer: { id: p.id, name: p.name, handle: p.handle, color: p.color, avatar_url: p.avatar_url } });
      } catch {}
      return;
    }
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
    return onNotificationTap((n) => openNotification(n));
  }, []);

  const playFromMap = async (msg: { type: string; [k: string]: unknown }) => {
    if (msg.type !== "play") return;
    const ids = msg.ids as number[];
    const videos = (await Promise.all(ids.map((id) => api.video(id).catch(() => null)))).filter(Boolean) as VideoItem[];
    if (videos.length) push({ name: "player", items: videos, index: Math.min(Number(msg.index) || 0, videos.length - 1) });
  };

  const openComments = useCallback((v: VideoItem) => setComments({ video: v }), []);
  // the video you were on when you opened a profile, marked "Just watched" in its grid
  const lastVideo = useRef<number | null>(null);
  const openPersona = useCallback((id: string, fromVideo?: number) => {
    if (fromVideo) lastVideo.current = fromVideo;
    push({ name: "profile", id });
  }, []);
  const openChat = useCallback((peer: ChatPeer) => push({ name: "chat", peer }), []);
  // a reply that is a video (asked for with #video): close the comments and play it
  const playVideo = useCallback(async (id: number) => {
    try {
      const v = await api.video(id);
      setComments(null);
      push({ name: "player", items: [v], index: 0 });
    } catch {}
  }, []);

  return (
    <View style={styles.root}>
      {/* main feed stays mounted so the scroll position survives navigation */}
      <View style={{ height: winH - navH, display: tab === "home" ? "flex" : "none" }}>
      <Feed
        key={mode}
        items={feed}
        topInset={insets.top}
        bottomInset={0}
        pageHeight={winH - navH}
        visible={tab === "home" && screen.name === "feed" && !comments}
        onOpenComments={openComments}
        onOpenPersona={openPersona}
        onChange={updateVideo}
        onNearEnd={() => loadFeed(true)}
        footer={
          <EmptyState
            title="You're caught up"
            text={error ? "Can't reach your PC right now. Videos already on your phone are above." : "New videos are being made for you. Check back in a few minutes."}
            action={{ label: "Check for new videos", onPress: () => loadFeed(true) }}
          />
        }
        empty={
          <EmptyState
            loading={loading}
            title={loading ? "Loading your feed" : error ? "Can't reach your PC" : "You're all caught up"}
            text={loading ? undefined : error ? `Check Tailscale is on and the server is running at ${SERVER}.` : "New videos are being made for you. Pull back in a few minutes."}
            action={loading ? undefined : { label: "Retry", onPress: () => { setLoading(true); loadFeed(); } }}
          />
        }
      />
      {screen.name === "feed" ? (
        <View style={[styles.topBar, { top: insets.top + 6 }]} pointerEvents="box-none">
          {error && feed.length ? (
            <View style={{ alignItems: "center" }}>
              <T style={styles.topTitle}>Offline · saved videos</T>
              <View style={styles.tabLine} />
            </View>
          ) : (
            <View style={styles.modes}>
              {(["quick", "study"] as const).map((m) => (
                <Pressable key={m} onPress={() => m !== mode && switchMode(m)} hitSlop={10} style={{ alignItems: "center" }}>
                  <T style={[styles.topTitle, m !== mode && styles.topTitleOff]}>{m === "quick" ? "Quick break" : "Study"}</T>
                  <View style={[styles.tabLine, m !== mode && { opacity: 0 }]} />
                </Pressable>
              ))}
            </View>
          )}
          <Pressable style={styles.historyBtn} onPress={() => push({ name: "history" })} hitSlop={12}>
            <Ionicons name="time-outline" size={25} color={V.fg} style={shadow} />
          </Pressable>
        </View>
      ) : null}
      </View>

      {/* other tabs stay mounted once opened, so the map and the weekly session keep their state */}
      {visited.has("creators") ? (
        <View style={[styles.tabPage, { bottom: navH, display: tab === "creators" ? "flex" : "none" }]}>
          <CreatorsScreen top={insets.top} onOpen={openPersona} onOpenRoom={() => openChat(ROOM)} />
        </View>
      ) : null}
      {visited.has("map") ? (
        <View style={[styles.tabPage, { bottom: navH, display: tab === "map" ? "flex" : "none" }]}>
          <WebTab ref={mapRef} path="/study/graph.html" top={insets.top} onMessage={playFromMap} />
        </View>
      ) : null}
      {visited.has("weekly") ? (
        <View style={[styles.tabPage, { bottom: navH, display: tab === "weekly" ? "flex" : "none" }]}>
          <WebTab ref={weeklyRef} path="/study/" top={insets.top} />
        </View>
      ) : null}
      {visited.has("inbox") ? (
        <View style={[styles.tabPage, { bottom: navH, display: tab === "inbox" ? "flex" : "none" }]}>
          <InboxScreen key={tab === "inbox" ? "open" : "closed"} top={insets.top} onOpen={openNotification} onOpenChat={openChat} onRead={loadUnread} />
        </View>
      ) : null}

      <View style={[styles.nav, { height: navH, paddingBottom: insets.bottom }]}>
        <NavItem icon="home" label="Home" on={tab === "home"} onPress={() => openTab("home")} />
        <NavItem icon="people" label="Creators" on={tab === "creators"} onPress={() => openTab("creators")} />
        <Pressable onPress={() => openTab("map")} style={styles.navCenter} hitSlop={6}>
          <View style={[styles.mapBtn, tab === "map" && { backgroundColor: C.text }]}>
            <Ionicons name="git-network-outline" size={20} color={tab === "map" ? C.ink : C.text} />
          </View>
          <T style={[styles.navLabel, tab === "map" && styles.navOn]}>Map</T>
        </Pressable>
        <NavItem icon="calendar" label="Weekly" on={tab === "weekly"} onPress={() => openTab("weekly")} />
        <NavItem icon="chatbox-ellipses" label="Inbox" on={tab === "inbox"} onPress={() => openTab("inbox")} badge={unread} />
      </View>

      <UpdateBanner bottom={navH} />

      {stack.slice(1).map((s, i) => {
        const isTop = i === stack.length - 2;
        const layer = { ...StyleSheet.absoluteFill, display: isTop ? ("flex" as const) : ("none" as const) };
        if (s.name === "profile")
          return (
            <SlideIn key={i} style={layer}>
              <ProfileScreen
                top={insets.top}
                id={s.id}
                lastWatched={lastVideo.current}
                onBack={pop}
                onPlay={(videos, index) => push({ name: "player", items: videos, index })}
                onMessage={openChat}
              />
            </SlideIn>
          );
        if (s.name === "chat")
          return (
            <SlideIn key={i} style={layer}>
              <ChatScreen peer={s.peer} top={insets.top} bottom={insets.bottom} onBack={pop} onOpenProfile={() => openPersona(s.peer.id)} onPlayVideo={playVideo} onOpenChat={openChat} />
            </SlideIn>
          );
        if (s.name === "history")
          return (
            <SlideIn key={i} style={layer}>
              <HistoryScreen top={insets.top} onBack={pop} onPlay={(videos, index) => push({ name: "player", items: videos, index })} />
            </SlideIn>
          );
        if (s.name === "player")
          return (
            <View key={i} style={[layer, { backgroundColor: V.bg }]}>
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
              <Pressable style={[styles.close, { top: insets.top + 8 }]} onPress={pop} hitSlop={12}><Ionicons name="chevron-back" size={30} color={C.text} /></Pressable>
            </View>
          );
        return null;
      })}

      <Comments
        video={comments?.video ?? null}
        highlight={comments?.highlight}
        onClose={() => setComments(null)}
        onCount={(n) => comments && comments.video.comments !== n && updateVideo({ ...comments.video, comments: n })}
        onPlayVideo={playVideo}
      />
    </View>
  );
}

function NavItem({ icon, label, on, onPress, badge }: { icon: "home" | "people" | "calendar" | "chatbox-ellipses"; label: string; on: boolean; onPress: () => void; badge?: number }) {
  return (
    <Pressable onPress={onPress} style={styles.navItem} hitSlop={6}>
      <View>
        <Ionicons name={on ? icon : (`${icon}-outline` as const)} size={25} color={on ? C.text : C.muted} />
        {badge ? <View style={styles.badge}><T style={styles.badgeText}>{badge > 9 ? "9+" : badge}</T></View> : null}
      </View>
      <T style={[styles.navLabel, on && styles.navOn]}>{label}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.ink },
  topBar: { position: "absolute", left: 16, right: 16, flexDirection: "row", justifyContent: "center", alignItems: "center" },
  historyBtn: { position: "absolute", right: 0, top: 0 },
  tabPage: { position: "absolute", left: 0, right: 0, top: 0 },
  nav: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", alignItems: "center", backgroundColor: V.bg, borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.line },
  navItem: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 6 },
  navCenter: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 6 },
  mapBtn: { width: 46, height: 28, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: C.raised, borderLeftWidth: 3, borderRightWidth: 3, borderLeftColor: C.accent, borderRightColor: C.like },
  navLabel: { color: C.muted, fontFamily: F.semibold, fontSize: 10, marginTop: 2 },
  navOn: { color: C.text },
  topTitle: { color: V.fg, fontFamily: F.bold, fontSize: 17, ...shadow },
  modes: { flexDirection: "row", gap: 22 },
  topTitleOff: { color: V.fgSoft, fontFamily: F.semibold },
  tabLine: { width: 28, height: 3, borderRadius: 2, backgroundColor: C.accent, marginTop: 5 },
  badge: { position: "absolute", right: -8, top: -6, backgroundColor: C.like, borderRadius: 9, minWidth: 18, height: 18, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  badgeText: { color: C.text, fontFamily: F.monoBold, fontSize: 10 },
  close: { position: "absolute", left: 16 },
});
