import { useEffect, useRef, useState } from "react";
import { Animated, PanResponder, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useEventListener } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { Avatar } from "../components/Avatar";
import { T } from "../components/T";
import { api, mediaUrl } from "../lib/api";
import { clock } from "../lib/format";
import { dropLocalVideo, localVideo } from "../lib/offline";
import type { VideoItem } from "../lib/types";
import { C, F, V, shadow } from "../theme";

type Props = {
  item: VideoItem;
  active: boolean;
  height: number;
  topInset: number;
  bottomInset: number;
  onOpenComments: (v: VideoItem) => void;
  onOpenPersona: (id: string, fromVideo?: number) => void;
  onChange: (v: VideoItem) => void;
};

const TOP_BAR = 44; // the "For you" bar sits above the video, like TikTok's tabs
const DOUBLE_TAP_MS = 250;

export function VideoCard({ item, active, height, topInset, bottomInset, onOpenComments, onOpenPersona, onChange }: Props) {
  // Chosen once per card: useVideoPlayer rebuilds the player whenever the source changes, so switching to the
  // downloaded copy mid-play (prefetch finishing) would restart the video and drop its watch time.
  const [uri] = useState(() => localVideo(item.id, item.bytes) ?? mediaUrl(item.url));
  const player = useVideoPlayer({ uri, useCaching: true }, (p) => {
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
  // "finished" means actually played (not scrubbed past) at least 90% of it; anything less stays in the feed
  const played = useRef(0);
  const lastT = useRef(0);
  const scrubbing = useRef(false);
  useEventListener(player, "timeUpdate", ({ currentTime }) => {
    if (scrubbing.current) return;
    const d = currentTime - lastT.current;
    if (d > 0 && d < 1.5) played.current += d; // normal or 2x playback; jumps don't count
    lastT.current = currentTime;
    if (player.duration) setProgress(currentTime / player.duration);
  });

  // If playback fails or stops moving, tell the PC (it can't see the phone's player) and switch to streaming
  // from the PC at the same point, dropping the downloaded copy in case that was the problem. Once per card.
  const recovered = useRef(false);
  const recover = (event: string, detail: Record<string, unknown>) => {
    api.report(item.id, event, { ...detail, source: uri.startsWith("file:") ? "phone" : "stream", at: player.currentTime, buffered: player.bufferedPosition, duration: player.duration });
    if (recovered.current) return;
    recovered.current = true;
    const at = player.currentTime;
    if (uri.startsWith("file:")) dropLocalVideo(item.id);
    player.replace({ uri: mediaUrl(item.url), useCaching: false });
    player.currentTime = at;
    lastT.current = at;
    if (activeRef.current && !pausedRef.current) player.play();
  };
  useEventListener(player, "statusChange", ({ status, error }) => {
    if (status === "error") recover("player error", { error: error?.message ?? String(error) });
  });
  const activeRef = useRef(active);
  activeRef.current = active;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  // stall watchdog: should be playing, but the time hasn't moved for 6 s
  useEffect(() => {
    if (!active || paused) return;
    let last = player.currentTime;
    let still = 0;
    const t = setInterval(() => {
      const now = player.currentTime;
      // we want it playing here, so a frozen clock is a stall whether the player says it's playing, buffering or stopped
      still = now === last ? still + 1 : 0;
      last = now;
      if (still === 6) recover("stalled", { status: player.status, playing: player.playing });
    }, 1000);
    return () => clearInterval(t);
  }, [active, paused, player]);

  useEffect(() => {
    if (active && !paused) player.play();
    else player.pause();
  }, [active, paused, player]);

  useEffect(() => {
    if (!active) return;
    player.playbackRate = 1;
    setFast(false);
    played.current = 0;
    lastT.current = 0;
    setPaused(false);
    player.currentTime = 0;
    return () => {
      // leaving this video: report how much was watched
      const dur = player.duration || item.duration_s || 0;
      const watched = played.current;
      if (watched > 1) {
        const completed = dur > 0 && watched >= dur * 0.9;
        api.watch(item.id, watched * 1000, dur * 1000, completed).catch(() => {});
      }
    };
  }, [active]);

  const itemRef = useRef(item);
  itemRef.current = item;

  // a short note over the video after a one-tap action
  const [note, setNote] = useState<string | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const say = (text: string) => {
    setNote(text);
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setNote(null), 2600);
  };
  useEffect(() => () => { if (noteTimer.current) clearTimeout(noteTimer.current); }, []);

  const [lostAt, setLostAt] = useState<number | null>(null);
  const markLost = () => {
    const t = player.currentTime;
    setLostAt(t);
    api.lost(item.id, t).catch(() => {});
    say(`Noted at ${clock(t)}. A review will go over it again.`);
  };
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
  useEffect(() => () => { if (tapTimer.current) clearTimeout(tapTimer.current); }, []);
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
        lastT.current = f * (player.duration || 0);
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

  // swipe left anywhere (except the scrub strip) opens the creator's page, like TikTok
  const swipe = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) =>
        g.dx < -18 && Math.abs(g.dx) > Math.abs(g.dy) * 2 && g.y0 < height - bottomInset - 34,
      onPanResponderTerminationRequest: () => true,
      onPanResponderRelease: (_, g) => {
        if (g.dx < -60 || g.vx < -0.5) onOpenPersona(itemRef.current.persona.id, itemRef.current.id);
      },
    }),
  ).current;

  const p = item.persona;
  const dur = player.duration || item.duration_s || 0;
  const shown = scrub ?? progress;
  return (
    <View style={[styles.wrap, { height }]} {...swipe.panHandlers}>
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
      {paused && scrub == null ? <Ionicons name="play" size={84} color={V.fgSoft} style={styles.pause} pointerEvents="none" /> : null}
      {isFast ? <T style={[styles.fast, { top: videoTop + 16 }]} pointerEvents="none">2× ▶▶</T> : null}
      {note ? <T style={[styles.note, { top: videoTop + 16 }]} pointerEvents="none">{note}</T> : null}
      {burst ? <HeartBurst key={burst.key} x={burst.x} y={burst.y} onDone={() => setBurst(null)} /> : null}

      <View style={[styles.rail, { bottom: bottomInset + 96 }]}>
        <Pressable onPress={() => onOpenPersona(p.id, item.id)} style={{ marginBottom: 6 }}>
          <Avatar name={p.name} color={p.color} url={p.avatar_url} size={48} ring />
        </Pressable>
        <RailButton icon="heart" label="got it" color={item.liked ? C.like : V.fg} onPress={() => react({ liked: !item.liked })} />
        <RailButton icon="chatbubble-ellipses" label={String(item.comments)} onPress={() => onOpenComments(item)} />
        {/* one tap instead of typing: where I stopped following, and "deal with this properly later" */}
        <RailButton icon="help-circle" label="lost me" color={lostAt != null ? C.accent : V.fg} onPress={markLost} />
        <RailButton icon="bookmark" label="later" color={item.saved ? C.save : V.fg} onPress={() => { const on = !item.saved; react({ saved: on }); say(on ? "Saved for Study mode" : "Removed from later"); }} />
      </View>

      {scrub != null ? (
        <View style={[styles.scrubTime, { bottom: bottomInset + 60 }]} pointerEvents="none">
          <T style={styles.scrubText}>
            <T style={[styles.scrubText, { color: V.fg }]}>{clock(scrub * dur)}</T>
            <T style={[styles.scrubText, { color: V.fgSoft }]}> / {clock(dur)}</T>
          </T>
        </View>
      ) : (
        <View style={[styles.info, { bottom: bottomInset + 20 }]}>
          <Pressable onPress={() => onOpenPersona(p.id, item.id)}>
            <T style={styles.name}>
              {p.name}
              <T style={styles.handle}>
                {"  "}{p.handle}
                {item.later ? " · saved for later" : item.reviewing ? ` · reviewing ${item.reviewing}` : item.revisit ? " · ↻ refresh" : ""}
              </T>
            </T>
          </Pressable>
          <T style={styles.title} numberOfLines={2}>{item.title}</T>
          <T style={styles.concept} numberOfLines={1}>{item.track.split(":")[0]} · {item.concept}</T>
        </View>
      )}

      {/* progress strip: a tall invisible touch area over a thin bar, thicker with a knob while dragging */}
      <View style={[styles.scrubArea, { bottom: bottomInset }]} {...pan.panHandlers}>
        <View style={[styles.track, scrub != null && styles.trackActive]}>
          <View style={{ width: `${shown * 100}%`, height: "100%", backgroundColor: V.fg, opacity: scrub != null ? 1 : 0.85 }} />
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
      <Ionicons name="heart" size={110} color={C.like} />
    </Animated.View>
  );
}

function RailButton({ icon, label, onPress, color = V.fg }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; color?: string }) {
  return (
    <Pressable onPress={onPress} style={styles.railBtn} hitSlop={8}>
      <Ionicons name={icon} size={36} color={color} style={styles.iconShadow} />
      <T style={styles.railLabel}>{label}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%", backgroundColor: V.bg },
  pause: { position: "absolute", alignSelf: "center", top: "42%" },
  note: { position: "absolute", alignSelf: "center", maxWidth: "80%", textAlign: "center", color: V.fg, fontFamily: F.medium, fontSize: 14, backgroundColor: V.scrim, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, overflow: "hidden" },
  fast: { position: "absolute", alignSelf: "center", color: V.fg, fontFamily: F.monoBold, fontSize: 13, backgroundColor: V.scrim, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14, overflow: "hidden" },
  rail: { position: "absolute", right: 8, alignItems: "center", gap: 16 },
  railBtn: { alignItems: "center" },
  iconShadow: { ...shadow },
  railLabel: { color: V.fg, fontFamily: F.monoBold, fontSize: 11, marginTop: 1, ...shadow },
  info: { position: "absolute", left: 14, right: 84 },
  name: { color: V.fg, fontFamily: F.bold, fontSize: 17, ...shadow },
  handle: { color: V.fgSoft, fontFamily: F.mono, fontSize: 12 },
  title: { color: V.fg, fontFamily: F.regular, fontSize: 15, marginTop: 4, lineHeight: 20, ...shadow },
  concept: { color: V.fgSoft, fontFamily: F.mono, fontSize: 11, marginTop: 3, ...shadow },
  scrubTime: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  scrubText: { fontFamily: F.monoBold, fontSize: 26, ...shadow },
  scrubArea: { position: "absolute", left: 0, right: 0, height: 22, justifyContent: "center" },
  track: { height: 2, backgroundColor: V.fgFaint, overflow: "hidden" },
  trackActive: { height: 6, borderRadius: 3 },
  knob: { position: "absolute", width: 8, height: 8, borderRadius: 4, marginLeft: -4, backgroundColor: V.fg, opacity: 0.9 },
  knobActive: { width: 16, height: 16, borderRadius: 8, marginLeft: -8, opacity: 1 },
});
