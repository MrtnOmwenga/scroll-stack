import { useEffect, useRef, useState } from "react";
import { Animated, PanResponder, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useEventListener } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { api, mediaUrl } from "./api";
import type { VideoItem } from "./types";
import { localVideo } from "./offline";

type Props = {
  item: VideoItem;
  active: boolean;
  height: number;
  topInset: number;
  bottomInset: number;
  onOpenComments: (v: VideoItem) => void;
  onOpenPersona: (id: string) => void;
  onChange: (v: VideoItem) => void;
};

const TOP_BAR = 44; // the "For you" bar sits above the video, like TikTok's tabs
const DOUBLE_TAP_MS = 250;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function VideoCard({ item, active, height, topInset, bottomInset, onOpenComments, onOpenPersona, onChange }: Props) {
  const player = useVideoPlayer({ uri: localVideo(item.id) ?? mediaUrl(item.url), useCaching: true }, (p) => {
    p.loop = true;
    p.timeUpdateEventInterval = 0.25;
    p.preservesPitch = true;
  });
  const [paused, setPaused] = useState(false);
  const { width } = useWindowDimensions();
  const side = useRef(false); // the current press started on the left or right third
  const fast = useRef(false);
  const [isFast, setIsFast] = useState(false);
  const setFast = (v: boolean) => { fast.current = v; setIsFast(v); };
  const [progress, setProgress] = useState(0);

  // 9:16 video fitted to the width, placed under the top bar (no cropping); what's left goes to the bottom,
  // where the name and title sit
  const videoH = Math.min(height, (width * 16) / 9);
  const videoTop = Math.min(height - videoH, topInset + TOP_BAR);

  // watch tracking for this activation
  const maxT = useRef(0);
  const lastT = useRef(0);
  const looped = useRef(false);
  const scrubbing = useRef(false);
  useEventListener(player, "timeUpdate", ({ currentTime }) => {
    if (scrubbing.current) return;
    if (currentTime < lastT.current - 1) looped.current = true;
    lastT.current = currentTime;
    maxT.current = Math.max(maxT.current, currentTime);
    if (player.duration) setProgress(currentTime / player.duration);
  });

  useEffect(() => {
    if (active && !paused) player.play();
    else player.pause();
  }, [active, paused, player]);

  useEffect(() => {
    if (!active) return;
    player.playbackRate = 1;
    setFast(false);
    maxT.current = 0;
    lastT.current = 0;
    looped.current = false;
    setPaused(false);
    player.currentTime = 0;
    return () => {
      // leaving this video: report how much was watched
      const dur = player.duration || item.duration_s || 0;
      const watched = looped.current ? dur : maxT.current;
      if (watched > 1) {
        const completed = looped.current || (dur > 0 && watched >= dur * 0.85);
        api.watch(item.id, watched * 1000, dur * 1000, completed).catch(() => {});
      }
    };
  }, [active]);

  const itemRef = useRef(item);
  itemRef.current = item;
  const react = async (patch: { liked?: boolean; saved?: boolean }) => {
    const cur = itemRef.current;
    onChange({ ...cur, ...patch });
    try {
      const r = await api.react(cur.id, patch);
      if (r) onChange({ ...cur, ...r }); // null: offline, queued; keep the optimistic state
    } catch {
      onChange(cur);
    }
  };

  // double tap = got it (with a heart where you tapped); single tap = pause, once the double-tap window has passed
  const lastTap = useRef(0);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [burst, setBurst] = useState<{ x: number; y: number; key: number } | null>(null);
  const onTap = (x: number, y: number) => {
    const now = Date.now();
    if (now - lastTap.current < DOUBLE_TAP_MS) {
      if (tapTimer.current) clearTimeout(tapTimer.current);
      tapTimer.current = null;
      lastTap.current = 0;
      setBurst({ x, y, key: now });
      if (!itemRef.current.liked) react({ liked: true });
      return;
    }
    lastTap.current = now;
    tapTimer.current = setTimeout(() => {
      tapTimer.current = null;
      setPaused((p) => !p);
    }, DOUBLE_TAP_MS);
  };

  // scrubbing: drag along the bottom strip; the drag moves the playhead relative to where it was
  const [scrub, setScrub] = useState<number | null>(null);
  const scrubStart = useRef(0);
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 4,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        scrubbing.current = true;
        scrubStart.current = player.duration ? player.currentTime / player.duration : 0;
        setScrub(scrubStart.current);
      },
      onPanResponderMove: (_, g) => setScrub(Math.min(1, Math.max(0, scrubStart.current + g.dx / width))),
      onPanResponderRelease: (_, g) => {
        const f = Math.min(1, Math.max(0, scrubStart.current + g.dx / width));
        if (player.duration) player.currentTime = f * player.duration;
        maxT.current = Math.max(maxT.current, f * (player.duration || 0));
        setProgress(f);
        setScrub(null);
        scrubbing.current = false;
      },
      onPanResponderTerminate: () => {
        setScrub(null);
        scrubbing.current = false;
      },
    }),
  ).current;

  const p = item.persona;
  const dur = player.duration || item.duration_s || 0;
  const shown = scrub ?? progress;
  return (
    <View style={[styles.wrap, { height }]}>
      <VideoView
        player={player}
        style={{ position: "absolute", left: 0, right: 0, top: videoTop, height: videoH }}
        contentFit="contain"
        nativeControls={false}
        surfaceType="textureView"
      />
      {/* touch layer above the video (the native view swallows touches): tap pauses, double tap likes, hold a side for 2x */}
      <Pressable
        style={StyleSheet.absoluteFill}
        delayLongPress={300}
        onPressIn={(e) => { side.current = e.nativeEvent.locationX < width * 0.33 || e.nativeEvent.locationX > width * 0.67; }}
        onPress={(e) => onTap(e.nativeEvent.locationX, e.nativeEvent.locationY)}
        onLongPress={() => {
          if (!side.current) return;
          player.playbackRate = 2;
          if (paused) setPaused(false);
          setFast(true);
        }}
        onPressOut={() => {
          if (!fast.current) return;
          player.playbackRate = 1;
          setFast(false);
        }}
      />
      {paused && scrub == null ? <Ionicons name="play" size={84} color="rgba(255,255,255,.75)" style={styles.pause} pointerEvents="none" /> : null}
      {isFast ? <Text style={[styles.fast, { top: videoTop + 16 }]} pointerEvents="none">2× ▶▶</Text> : null}
      {burst ? <HeartBurst key={burst.key} x={burst.x} y={burst.y} onDone={() => setBurst(null)} /> : null}

      <View style={[styles.rail, { bottom: bottomInset + 96 }]}>
        <Pressable onPress={() => onOpenPersona(p.id)} style={[styles.avatar, { backgroundColor: p.color }]}>
          <Text style={styles.avatarText}>{p.name[0]}</Text>
        </Pressable>
        <RailButton icon="heart" label="got it" color={item.liked ? "#fe2c55" : "#fff"} onPress={() => react({ liked: !item.liked })} />
        <RailButton icon="chatbubble-ellipses" label={String(item.comments)} onPress={() => onOpenComments(item)} />
        <RailButton icon="star" label="revisit" color={item.saved ? "#ffc53d" : "#fff"} onPress={() => react({ saved: !item.saved })} />
      </View>

      {scrub != null ? (
        <View style={[styles.scrubTime, { bottom: bottomInset + 60 }]} pointerEvents="none">
          <Text style={styles.scrubText}>
            <Text style={{ color: "#fff" }}>{clock(scrub * dur)}</Text>
            <Text style={{ color: "#aaa" }}> / {clock(dur)}</Text>
          </Text>
        </View>
      ) : (
        <View style={[styles.info, { bottom: bottomInset + 20 }]}>
          <Pressable onPress={() => onOpenPersona(p.id)}>
            <Text style={styles.name}>
              {p.name}
              <Text style={styles.handle}>
                {"  "}{p.handle}
                {item.reviewing ? ` · reviewing ${item.reviewing}` : item.revisit ? " · ↻ refresh" : ""}
              </Text>
            </Text>
          </Pressable>
          <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
          <Text style={styles.concept} numberOfLines={1}>{item.track.split(":")[0]} · {item.concept}</Text>
        </View>
      )}

      {/* progress strip: a tall invisible touch area over a thin bar, thicker with a knob while dragging */}
      <View style={[styles.scrubArea, { bottom: bottomInset }]} {...pan.panHandlers}>
        <View style={[styles.track, scrub != null && styles.trackActive]}>
          <View style={{ width: `${shown * 100}%`, height: "100%", backgroundColor: scrub != null ? "#fff" : "rgba(255,255,255,.85)" }} />
        </View>
        <View style={[styles.knob, scrub != null && styles.knobActive, { left: `${shown * 100}%` }]} />
      </View>
    </View>
  );
}

function HeartBurst({ x, y, onDone }: { x: number; y: number; onDone: () => void }) {
  const a = useRef(new Animated.Value(0)).current;
  const tilt = useRef((Math.random() - 0.5) * 40).current;
  useEffect(() => {
    Animated.sequence([
      Animated.spring(a, { toValue: 1, useNativeDriver: true, friction: 4, tension: 120 }),
      Animated.timing(a, { toValue: 2, duration: 380, delay: 220, useNativeDriver: true }),
    ]).start(onDone);
  }, []);
  const scale = a.interpolate({ inputRange: [0, 1, 2], outputRange: [0.3, 1, 1.6] });
  const opacity = a.interpolate({ inputRange: [0, 0.2, 1, 2], outputRange: [0, 1, 1, 0] });
  const translateY = a.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 0, -80] });
  return (
    <Animated.View
      pointerEvents="none"
      style={{ position: "absolute", left: x - 55, top: y - 55, opacity, transform: [{ translateY }, { scale }, { rotate: `${tilt}deg` }] }}
    >
      <Ionicons name="heart" size={110} color="#fe2c55" />
    </Animated.View>
  );
}

function RailButton({ icon, label, onPress, color = "#fff" }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; color?: string }) {
  return (
    <Pressable onPress={onPress} style={styles.railBtn} hitSlop={8}>
      <Ionicons name={icon} size={38} color={color} style={styles.iconShadow} />
      <Text style={styles.railLabel}>{label}</Text>
    </Pressable>
  );
}

const shadow = { textShadowColor: "rgba(0,0,0,.6)", textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } };
const styles = StyleSheet.create({
  wrap: { width: "100%", backgroundColor: "#000" },
  pause: { position: "absolute", alignSelf: "center", top: "42%" },
  fast: { position: "absolute", alignSelf: "center", color: "#fff", fontWeight: "800", fontSize: 15, backgroundColor: "rgba(0,0,0,.55)", paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14, overflow: "hidden" },
  rail: { position: "absolute", right: 8, alignItems: "center", gap: 16 },
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: "#fff", marginBottom: 6 },
  avatarText: { fontSize: 21, fontWeight: "900", color: "#0b0d14" },
  railBtn: { alignItems: "center" },
  iconShadow: { ...shadow },
  railLabel: { color: "#fff", fontSize: 12, fontWeight: "700", marginTop: 1, ...shadow },
  info: { position: "absolute", left: 14, right: 84 },
  name: { color: "#fff", fontWeight: "800", fontSize: 17, ...shadow },
  handle: { color: "rgba(255,255,255,.75)", fontWeight: "600", fontSize: 13 },
  title: { color: "#fff", fontSize: 15, marginTop: 4, lineHeight: 20, ...shadow },
  concept: { color: "rgba(255,255,255,.7)", fontSize: 13, marginTop: 2, ...shadow },
  scrubTime: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  scrubText: { fontSize: 28, fontWeight: "800", ...shadow },
  scrubArea: { position: "absolute", left: 0, right: 0, height: 22, justifyContent: "center" },
  track: { height: 2, marginHorizontal: 0, backgroundColor: "rgba(255,255,255,.2)", overflow: "hidden" },
  trackActive: { height: 6, borderRadius: 3 },
  knob: { position: "absolute", width: 8, height: 8, borderRadius: 4, marginLeft: -4, backgroundColor: "#fff", opacity: 0.9 },
  knobActive: { width: 16, height: 16, borderRadius: 8, marginLeft: -8, opacity: 1 },
});
