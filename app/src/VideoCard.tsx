import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useEventListener } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { api, mediaUrl } from "./api";
import type { VideoItem } from "./types";
import { localVideo } from "./offline";

type Props = {
  item: VideoItem;
  active: boolean;
  height: number;
  bottomInset: number;
  onOpenComments: (v: VideoItem) => void;
  onOpenPersona: (id: string) => void;
  onChange: (v: VideoItem) => void;
};

export function VideoCard({ item, active, height, bottomInset, onOpenComments, onOpenPersona, onChange }: Props) {
  const player = useVideoPlayer({ uri: localVideo(item.id) ?? mediaUrl(item.url), useCaching: true }, (p) => {
    p.loop = true;
    p.timeUpdateEventInterval = 0.25;
    p.preservesPitch = true;
  });
  const [paused, setPaused] = useState(false);
  const { width } = useWindowDimensions();
  const side = useRef(false);  // the current press started on the left or right third
  const fast = useRef(false);
  const [isFast, setIsFast] = useState(false);
  const setFast = (v: boolean) => { fast.current = v; setIsFast(v); };
  const [progress, setProgress] = useState(0);

  // watch tracking for this activation
  const maxT = useRef(0);
  const lastT = useRef(0);
  const looped = useRef(false);
  useEventListener(player, "timeUpdate", ({ currentTime }) => {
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

  const react = async (patch: { liked?: boolean; saved?: boolean }) => {
    onChange({ ...item, ...patch });
    try {
      const r = await api.react(item.id, patch);
      if (r) onChange({ ...item, ...r }); // null: offline, queued; keep the optimistic state
    } catch {
      onChange(item);
    }
  };

  const p = item.persona;
  return (
    <View style={[styles.wrap, { height }]}>
      {/* contain, not cover: videos are 9:16 and most phones are taller, so cover would crop the sides */}
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} surfaceType="textureView" />
      {/* touch layer above the video (the native view swallows touches): tap pauses, hold a side for 2x */}
      <Pressable
        style={StyleSheet.absoluteFill}
        delayLongPress={300}
        onPressIn={(e) => { side.current = e.nativeEvent.locationX < width * 0.33 || e.nativeEvent.locationX > width * 0.67; }}
        onPress={() => setPaused((x) => !x)}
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
      {paused ? <Text style={styles.pause} pointerEvents="none">▶</Text> : null}
      {isFast ? <Text style={[styles.fast, { top: 70 }]} pointerEvents="none">2× ▶▶</Text> : null}

      <View style={[styles.rail, { bottom: bottomInset + 110 }]}>
        <Pressable onPress={() => onOpenPersona(p.id)} style={[styles.avatar, { backgroundColor: p.color }]}>
          <Text style={styles.avatarText}>{p.name[0]}</Text>
        </Pressable>
        <RailButton icon={item.liked ? "♥" : "♡"} label="got it" color={item.liked ? "#ff4d6d" : "#fff"} onPress={() => react({ liked: !item.liked })} />
        <RailButton icon={item.saved ? "★" : "☆"} label="revisit" color={item.saved ? "#ffc53d" : "#fff"} onPress={() => react({ saved: !item.saved })} />
        <RailButton icon="💬" label={String(item.comments)} onPress={() => onOpenComments(item)} />
      </View>

      <View style={[styles.info, { bottom: bottomInset + 24 }]}>
        <Pressable onPress={() => onOpenPersona(p.id)}>
          <Text style={styles.handle}>
            {p.handle}
            {item.reviewing ? `  · reviewing ${item.reviewing}` : item.revisit ? "  · ↻ refresh" : ""}
          </Text>
        </Pressable>
        <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
        <Text style={styles.concept} numberOfLines={1}>{item.track.split(":")[0]} · {item.concept}</Text>
      </View>
      <View style={[styles.progress, { bottom: bottomInset }]}>
        <View style={{ width: `${progress * 100}%`, height: 3, backgroundColor: p.color }} />
      </View>
    </View>
  );
}

function RailButton({ icon, label, onPress, color = "#fff" }: { icon: string; label: string; onPress: () => void; color?: string }) {
  return (
    <Pressable onPress={onPress} style={styles.railBtn} hitSlop={8}>
      <Text style={[styles.railIcon, { color }]}>{icon}</Text>
      <Text style={styles.railLabel}>{label}</Text>
    </Pressable>
  );
}

const shadow = { textShadowColor: "rgba(0,0,0,.8)", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } };
const styles = StyleSheet.create({
  wrap: { width: "100%", backgroundColor: "#0b0d14" },
  pause: { position: "absolute", alignSelf: "center", top: "42%", fontSize: 72, color: "rgba(255,255,255,.8)" },
  fast: { position: "absolute", alignSelf: "center", color: "#fff", fontWeight: "800", fontSize: 15, backgroundColor: "rgba(0,0,0,.55)", paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14, overflow: "hidden" },
  rail: { position: "absolute", right: 10, alignItems: "center", gap: 18 },
  avatar: { width: 50, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#fff", marginBottom: 6 },
  avatarText: { fontSize: 22, fontWeight: "900", color: "#0b0d14" },
  railBtn: { alignItems: "center" },
  railIcon: { fontSize: 34, ...shadow },
  railLabel: { color: "#fff", fontSize: 12, fontWeight: "700", ...shadow },
  info: { position: "absolute", left: 14, right: 90 },
  handle: { color: "#fff", fontWeight: "800", fontSize: 15, ...shadow },
  title: { color: "#fff", fontSize: 15, marginTop: 4, fontWeight: "600", ...shadow },
  concept: { color: "#c9cee0", fontSize: 13, marginTop: 3, ...shadow },
  progress: { position: "absolute", left: 0, right: 0, height: 3, backgroundColor: "rgba(255,255,255,.15)" },
});
