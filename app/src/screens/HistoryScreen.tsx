import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Image, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { EmptyState } from "../components/EmptyState";
import { Loader } from "../components/Loader";
import { ScreenHeader } from "../components/ScreenHeader";
import { T } from "../components/T";
import { api, mediaUrl } from "../lib/api";
import { clock } from "../lib/format";
import type { HistoryItem } from "../lib/types";
import { C, F, V } from "../theme";

const COLS = 3;
type Row = { kind: "day"; label: string } | { kind: "tiles"; items: { v: HistoryItem; index: number }[] };

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const days = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
}

/** Rows for the list: a heading per day, then that day's videos three to a row. */
function toRows(items: HistoryItem[]): Row[] {
  const rows: Row[] = [];
  let day = "";
  let tiles: { v: HistoryItem; index: number }[] = [];
  const flush = () => { if (tiles.length) rows.push({ kind: "tiles", items: tiles }); tiles = []; };
  items.forEach((v, index) => {
    const label = dayLabel(v.last_watched);
    if (label !== day) {
      flush();
      rows.push({ kind: "day", label });
      day = label;
    }
    tiles.push({ v, index });
    if (tiles.length === COLS) flush();
  });
  flush();
  return rows;
}

/** Every video you've watched, newest first, grouped by day. Tapping one plays it with the rest after it. */
export function HistoryScreen({ top, onBack, onPlay }: { top: number; onBack: () => void; onPlay: (videos: HistoryItem[], index: number) => void }) {
  const { width } = useWindowDimensions();
  const tile = (width - 2 * (COLS - 1)) / COLS;
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [more, setMore] = useState(true);

  const load = useCallback(async (append: boolean) => {
    try {
      const before = append ? items[items.length - 1]?.last_watched : undefined;
      const page = await api.history(before);
      setItems((cur) => (append ? [...cur, ...page.filter((p) => !cur.some((c) => c.id === p.id))] : page));
      setMore(page.length > 0);
      setState("ready");
    } catch {
      if (!append) setState("error");
    }
  }, [items]);

  useEffect(() => { load(false); }, []);

  return (
    <View style={[styles.screen, { paddingTop: top }]}>
      <ScreenHeader title="Watch history" onBack={onBack} />
      {state === "loading" ? (
        <View style={styles.center}><Loader /></View>
      ) : state === "error" ? (
        <EmptyState title="Can’t reach your PC" text="Your history is kept on your PC. Check Tailscale is on." action={{ label: "Retry", onPress: () => { setState("loading"); load(false); } }} />
      ) : !items.length ? (
        <EmptyState title="Nothing watched yet" text="Videos you watch show up here, so you can find them again." />
      ) : (
        <FlatList
          data={toRows(items)}
          keyExtractor={(r, i) => (r.kind === "day" ? `d-${r.label}` : `t-${r.items[0].v.id}-${i}`)}
          onEndReached={() => more && load(true)}
          onEndReachedThreshold={0.5}
          contentContainerStyle={{ paddingBottom: 30 }}
          renderItem={({ item: r }) =>
            r.kind === "day" ? (
              <T style={styles.day}>{r.label}</T>
            ) : (
              <View style={styles.row}>
                {r.items.map(({ v, index }) => (
                  <Pressable key={v.id} style={{ width: tile, height: tile * (16 / 9), backgroundColor: C.surface }} onPress={() => onPlay(items, index)}>
                    {v.thumb ? <Image source={{ uri: mediaUrl(v.thumb) }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
                    <View style={styles.shade} />
                    <T style={styles.name} numberOfLines={1}>{v.persona.name}</T>
                    <View style={styles.foot}>
                      <Ionicons name={v.finished ? "checkmark-circle" : "play-outline"} size={13} color={V.fg} />
                      <T style={styles.tileText}>{clock(v.duration_s ?? 0)}</T>
                      {v.saved ? <Ionicons name="bookmark" size={12} color={C.save} /> : null}
                    </View>
                  </Pressable>
                ))}
              </View>
            )
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.ink },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  day: { color: C.text, fontFamily: F.bold, fontSize: 15, paddingHorizontal: 14, paddingTop: 18, paddingBottom: 8 },
  row: { flexDirection: "row", gap: 2, marginBottom: 2 },
  shade: { position: "absolute", left: 0, right: 0, bottom: 0, height: 44, backgroundColor: V.scrim },
  name: { position: "absolute", left: 6, right: 6, bottom: 22, fontFamily: F.semibold, fontSize: 12, color: V.fg },
  foot: { position: "absolute", left: 6, bottom: 5, flexDirection: "row", alignItems: "center", gap: 4 },
  tileText: { fontFamily: F.monoBold, fontSize: 11, color: V.fg },
});
