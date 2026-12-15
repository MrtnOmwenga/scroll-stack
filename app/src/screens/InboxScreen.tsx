import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Avatar } from "../components/Avatar";
import { RoomAvatar } from "./ChatScreen";
import { Loader } from "../components/Loader";
import { ScreenHeader } from "../components/ScreenHeader";
import { T } from "../components/T";
import { api } from "../lib/api";
import { ago } from "../lib/format";
import type { Conversation, CreatorSummary, Notification } from "../lib/types";
import { C, R } from "../theme";

type Props = {
  top: number;
  onOpen: (n: Notification) => void;
  onOpenChat: (c: { id: string; name: string; handle: string; color: string; avatar_url: string | null }) => void;
  /** the unread count changed here (mark all as read) */
  onRead: () => void;
};

/** Messages with creators on top, then activity (replies, reminders). */
export function InboxScreen({ top, onOpen, onOpenChat, onRead }: Props) {
  const [items, setItems] = useState<Notification[] | null>(null);
  const [convos, setConvos] = useState<Conversation[]>([]);
  const [people, setPeople] = useState<Map<string, CreatorSummary>>(new Map());
  useEffect(() => {
    api.notifications().then((r) => setItems(r.items)).catch(() => setItems([]));
    // "Ask anyone" lives at the top of the Creators tab
    api.conversations().then((cs) => setConvos(cs.filter((c) => c.persona_id !== "room"))).catch(() => {});
    api.personas().then((ps) => setPeople(new Map(ps.map((p) => [p.id, p])))).catch(() => {});
  }, []);

  const anyUnread = (items ?? []).some((n) => !n.read_at) || convos.some((c) => c.unread);
  const readAll = async () => {
    const now = new Date().toISOString();
    setItems((xs) => xs && xs.map((n) => ({ ...n, read_at: n.read_at ?? now })));
    setConvos((cs) => cs.map((c) => ({ ...c, unread: 0 })));
    await api.readAll().catch(() => {});
    onRead();
  };

  return (
    <View style={[styles.screen, { paddingTop: top }]}>
      <ScreenHeader
        title="Inbox"
        right={anyUnread ? (
          <Pressable onPress={readAll} hitSlop={12} accessibilityLabel="Mark all as read">
            <Ionicons name="checkmark-done" size={24} color={C.accent} />
          </Pressable>
        ) : null}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 20 }}>
        <T v="label" style={styles.section}>Messages</T>
        {convos.length ? (
          convos.map((c) => {
            const p = people.get(c.persona_id);
            return (
              <Pressable key={c.persona_id} style={styles.row} onPress={() => onOpenChat({ id: c.persona_id, name: c.name, handle: c.handle, color: c.color ?? C.accent, avatar_url: p?.avatar_url ?? null })}>
                {c.persona_id === "room" ? <RoomAvatar size={48} /> : <Avatar name={c.name} color={c.color ?? C.accent} url={p?.avatar_url} size={48} />}
                <View style={{ flex: 1 }}>
                  <T v="heading">{c.name}</T>
                  <T v="small" numberOfLines={1} color={c.unread ? C.text : C.muted}>{c.author === "me" ? "You: " : ""}{c.body}</T>
                </View>
                <View style={{ alignItems: "flex-end", gap: 6 }}>
                  {c.created_at ? <T v="meta" style={{ fontSize: 11 }}>{ago(c.created_at)}</T> : null}
                  {c.unread ? <View style={styles.unread} /> : null}
                </View>
              </Pressable>
            );
          })
        ) : (
          <T v="small" style={styles.hint}>Message a creator from their page (swipe left on a video) to ask about anything.</T>
        )}

        <T v="label" style={styles.section}>Activity</T>
        {items === null ? (
          <View style={{ padding: 30 }}><Loader /></View>
        ) : items.length ? (
          items.map((n) => {
            const p = n.from_persona ? people.get(n.from_persona) : undefined;
            return (
              <Pressable key={n.id} style={styles.row} onPress={() => onOpen(n)}>
                {p ? <Avatar name={p.name} color={p.color} url={p.avatar_url} size={40} /> : <View style={[styles.sys, { backgroundColor: n.color ?? C.raised }]} />}
                <View style={{ flex: 1, opacity: n.read_at ? 0.6 : 1 }}>
                  <T v="heading" style={{ fontSize: 15 }}>{n.title}</T>
                  {n.body ? <T v="small" numberOfLines={2}>{n.body}</T> : null}
                </View>
                <T v="meta" style={{ fontSize: 11 }}>{ago(n.created_at)}</T>
              </Pressable>
            );
          })
        ) : (
          <T v="small" style={styles.hint}>Nothing yet. Ask a question in the comments and the creators reply here.</T>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.ink },
  section: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
  unread: { width: 9, height: 9, borderRadius: R.pill, backgroundColor: C.like },
  sys: { width: 40, height: 40, borderRadius: 20 },
  hint: { paddingHorizontal: 16, paddingVertical: 8 },
});
