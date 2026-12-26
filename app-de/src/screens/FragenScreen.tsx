// Fragen: every conversation with the tutor (from cards or general), newest first, plus a new general question.
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { Button } from "../components/Button";
import { T } from "../components/T";
import { api } from "../lib/api";
import type { Thread } from "../lib/types";
import { C, R } from "../theme";
import { FragSheet } from "../learn/FragSheet";

const when = (s: string | null) => {
  if (!s) return "";
  const d = new Date(s);
  const days = Math.floor((Date.now() - d.getTime()) / 86400_000);
  return days === 0 ? d.toTimeString().slice(0, 5) : days === 1 ? "gestern" : `vor ${days} Tagen`;
};

export function FragenScreen({ active }: { active: boolean }) {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState<{ threadId?: number; cardId?: string } | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    api.threads().then((t) => { setThreads(t); setError(false); }).catch(() => setError(true)).finally(() => setLoading(false));
  }, []);
  useEffect(() => { if (active) load(); }, [active, load]);

  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: 20, paddingBottom: 8, gap: 12 }}>
        <T v="display">Fragen</T>
        <Button label="Neue Frage" en="new question" icon="add" onPress={() => setOpen({})} />
        {error ? <T v="small" color={C.bad}>No connection to the PC.</T> : null}
      </View>
      <FlatList
        data={threads}
        keyExtractor={(t) => String(t.id)}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={C.accent} />}
        contentContainerStyle={{ padding: 20, paddingTop: 8, gap: 10 }}
        ListEmptyComponent={loading ? undefined : <T v="small">No questions yet. Ask from any card with &quot;Frag&quot;, or start one here.</T>}
        renderItem={({ item }) => (
          <Pressable onPress={() => setOpen({ threadId: item.id, cardId: item.card_id ?? undefined })}
            style={{ padding: 14, borderRadius: R.md, backgroundColor: C.surface, gap: 4 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
              <T v="meta" numberOfLines={1} style={{ flex: 1 }}>{item.concept ?? (item.card_id ? `Karte ${item.card_id}` : "Allgemein")}</T>
              <T v="meta">{when(item.last_at)}</T>
            </View>
            <T numberOfLines={2}>{item.last ?? ""}</T>
            <Ionicons name="chevron-forward" size={14} color={C.faint} style={{ position: "absolute", right: 10, bottom: 12 }} />
          </Pressable>
        )}
      />
      <FragSheet open={!!open} threadId={open?.threadId} cardId={open?.cardId} onClose={() => { setOpen(null); load(); }} />
    </View>
  );
}
