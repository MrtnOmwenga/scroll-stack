import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { Avatar } from "../components/Avatar";
import { T } from "../components/T";
import { C, F } from "../theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../lib/api";
import type { Comment, VideoItem } from "../lib/types";

type Props = { video: VideoItem | null; highlight?: number | null; onClose: () => void; onCount: (n: number) => void };

// TikTok-style dates: "now", "5m", "3h", "2d", then "12-13"
const when = (iso: string) => {
  const d = new Date(iso);
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  return `${d.getMonth() + 1}-${d.getDate()}`;
};

export function Comments({ video, highlight, onClose, onCount }: Props) {
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<Comment[]>([]);
  const [outbox, setOutbox] = useState<Comment[]>([]);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [offline, setOffline] = useState(false);
  const [open, setOpen] = useState<Set<number>>(new Set()); // threads with their replies shown
  const input = useRef<{ focus: () => void; blur: () => void } | null>(null);
  const scroll = useRef<{ scrollTo: (o: { y: number; animated?: boolean }) => void; scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null);
  const positions = useRef(new Map<number, number>());

  // pull the sheet down to close it, like TikTok: from anywhere when the list is at the top, or by the header
  const drag = useRef(new Animated.Value(0)).current;
  const scrollY = useRef(0);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const pull = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => g.dy > 8 && g.dy > Math.abs(g.dx) * 1.5 && scrollY.current <= 0,
      onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 120 || g.vy > 0.9) closeRef.current();
        else Animated.spring(drag, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
      },
      onPanResponderTerminate: () => Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start(),
    }),
  ).current;
  useEffect(() => {
    if (video) { drag.setValue(0); scrollY.current = 0; }
  }, [video, drag]);

  const load = useCallback(async () => {
    if (!video) return;
    try {
      const c = await api.comments(video.id);
      setItems(c);
      onCount(c.length);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, [video?.id]);

  // poll while open so creator replies appear; also retry anything that failed to send
  useEffect(() => {
    if (!video) return;
    setItems([]);
    setOpen(new Set());
    load();
    const t = setInterval(async () => {
      await load();
      for (const p of outboxRef.current) send(p.body, p.parent_id ?? undefined, String(p.id));
    }, 4000);
    return () => clearInterval(t);
  }, [video?.id]);

  const outboxRef = useRef<Comment[]>([]);
  outboxRef.current = outbox;

  const send = async (body: string, parentId?: number, clientId = `${Date.now()}-${Math.random()}`) => {
    if (!video) return;
    try {
      await api.comment(video.id, body, clientId, parentId);
      setOutbox((o) => o.filter((x) => String(x.id) !== clientId));
      load();
    } catch {
      setOutbox((o) =>
        o.some((x) => String(x.id) === clientId)
          ? o
          : [...o, { id: clientId as unknown as number, parent_id: parentId ?? null, author: "me", body, created_at: new Date().toISOString(), persona: null, pending: true }],
      );
    }
  };

  const all = [...items, ...outbox];
  const byId = new Map(all.map((c) => [c.id, c]));
  // threads are one level deep, like TikTok: every reply sits under its top-level comment
  const rootOf = (c: Comment): number => {
    let cur = c;
    while (cur.parent_id && byId.has(cur.parent_id)) cur = byId.get(cur.parent_id)!;
    return cur.id;
  };
  const top = all.filter((c) => !c.parent_id);
  const repliesOf = (id: number) => all.filter((c) => c.parent_id && rootOf(c) === id);

  const submit = () => {
    const body = text.trim();
    if (!body) return;
    setText("");
    if (replyTo) setOpen((o) => new Set(o).add(rootOf(replyTo)));
    else setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 300);
    send(body, replyTo?.id);
    setReplyTo(null);
  };

  // opening from a notification: expand that thread and scroll to it
  useEffect(() => {
    if (!highlight) return;
    const c = byId.get(highlight);
    if (c) setOpen((o) => new Set(o).add(rootOf(c)));
  }, [highlight, items.length]);
  useEffect(() => {
    if (!highlight) return;
    const c = byId.get(highlight);
    const y = c ? positions.current.get(rootOf(c)) : undefined;
    if (y != null) setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, y - 40), animated: true }), 150);
  }, [highlight, items.length, open.size]);

  const startReply = (c: Comment) => {
    setReplyTo(c);
    // Android drops a focus() made inside the same tap, and ignores it if the input is already focused with the
    // keyboard dismissed: blur, then focus on the next frame
    input.current?.blur();
    setTimeout(() => input.current?.focus(), 60);
  };

  const row = (c: Comment, isReply: boolean) => {
    const name = c.persona ? c.persona.name : "You";
    const replyingTo = isReply && c.parent_id && byId.get(c.parent_id)?.parent_id ? byId.get(c.parent_id) : null;
    return (
      <View key={c.id} style={[styles.row, isReply && styles.replyRow, c.id === highlight && styles.highlight]}>
        <CommentAvatar c={c} size={isReply ? 26 : 38} />
        <View style={{ flex: 1 }}>
          <View style={styles.nameRow}>
            <T style={styles.name}>{name}</T>
            {c.persona ? <T style={styles.creatorTag}>Creator</T> : null}
            {!isReply && c.author === video?.persona.id ? <T style={styles.pinned}>· Pinned</T> : null}
          </View>
          <T style={styles.body}>
            {replyingTo ? <T style={styles.mention}>@{replyingTo.persona?.name ?? "you"} </T> : null}
            {c.body}
          </T>
          <View style={styles.meta}>
            <T style={styles.date}>{c.pending ? "sending…" : when(c.created_at)}</T>
            {!c.pending ? (
              <Pressable onPress={() => startReply(c)} hitSlop={8}>
                <T style={styles.replyBtn}>Reply</T>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    );
  };

  const thread = (c: Comment) => {
    const replies = repliesOf(c.id);
    const shown = open.has(c.id);
    return (
      <View key={c.id} onLayout={(e) => positions.current.set(c.id, e.nativeEvent.layout.y)} style={styles.thread}>
        {row(c, false)}
        {shown ? replies.map((r) => row(r, true)) : null}
        {replies.length ? (
          <Pressable
            style={styles.viewReplies}
            onPress={() => setOpen((o) => { const n = new Set(o); if (shown) n.delete(c.id); else n.add(c.id); return n; })}
            hitSlop={6}
          >
            <View style={styles.dash} />
            <T style={styles.viewRepliesText}>{shown ? "Hide" : `View ${replies.length} ${replies.length === 1 ? "reply" : "replies"}`}</T>
            <Ionicons name={shown ? "chevron-up" : "chevron-down"} size={14} color="#a1a1a1" />
          </Pressable>
        ) : null}
      </View>
    );
  };

  return (
    <Modal visible={!!video} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <Animated.View style={[styles.sheet, { transform: [{ translateY: drag }] }]} {...pull.panHandlers}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
          <View style={styles.grab} />
          <View style={styles.header}>
            <T style={styles.headerText}>{all.length} comments</T>
            <Pressable onPress={onClose} hitSlop={12} style={styles.closeBtn}>
              <Ionicons name="close" size={18} color="#fff" />
            </Pressable>
          </View>
          {offline ? <T style={styles.offline}>Can’t reach your PC. Comments will send when it’s back.</T> : null}
          <ScrollView
            ref={scroll as never}
            onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y; }}
            scrollEventThrottle={32}
            style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
            {top.length ? top.map(thread) : <T style={styles.empty}>Ask anything you didn’t get. The creators reply.</T>}
          </ScrollView>
          {replyTo ? (
            <View style={styles.replyingBar}>
              <T style={styles.replying}>Replying to {replyTo.persona?.name ?? "yourself"}</T>
              <Pressable onPress={() => setReplyTo(null)} hitSlop={10}><Ionicons name="close" size={16} color="#a1a1a1" /></Pressable>
            </View>
          ) : null}
          <View style={[styles.inputRow, { paddingBottom: insets.bottom + 8 }]}>
            <View style={[styles.avatar, { width: 36, height: 36, borderRadius: 18, backgroundColor: "#3a3a3a" }]}>
              <Ionicons name="person" size={18} color="#bbb" />
            </View>
            <View style={styles.inputPill}>
              <TextInput
                ref={input as never}
                style={styles.input}
                value={text}
                onChangeText={setText}
                placeholder={replyTo ? `Reply to ${replyTo.persona?.name ?? "yourself"}…` : "Add comment…"}
                placeholderTextColor="#8a8a8a"
                multiline
              />
              {text.trim() ? (
                <Pressable onPress={submit} style={styles.send} hitSlop={8}>
                  <Ionicons name="arrow-up" size={18} color={C.onAccent} />
                </Pressable>
              ) : (
                <Ionicons name="at" size={22} color="#cfcfcf" style={{ marginRight: 6 }} />
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Animated.View>
    </Modal>
  );
}

function CommentAvatar({ c, size }: { c: Comment; size: number }) {
  if (!c.persona)
    return (
      <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: C.raised }]}>
        <Ionicons name="person" size={size * 0.5} color={C.muted} />
      </View>
    );
  return <Avatar name={c.persona.name} color={c.persona.color} url={c.persona.avatar_url} size={size} />;
}

const styles = StyleSheet.create({
  backdrop: { flex: 0.3 },
  sheet: { flex: 0.7, backgroundColor: C.surface, borderTopLeftRadius: 14, borderTopRightRadius: 14 },
  grab: { alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: C.line, marginTop: 8 },
  header: { alignItems: "center", justifyContent: "center", paddingVertical: 14 },
  headerText: { color: "#fff", fontFamily: F.bold, fontSize: 14 },
  closeBtn: { position: "absolute", right: 14, top: 10, width: 28, height: 28, borderRadius: 14, backgroundColor: C.raised, alignItems: "center", justifyContent: "center" },
  offline: { color: "#ffb547", paddingHorizontal: 16, paddingBottom: 8, fontSize: 13 },
  empty: { color: "#8a8a8a", textAlign: "center", marginTop: 40 },
  thread: { marginTop: 14 },
  row: { flexDirection: "row", gap: 12 },
  replyRow: { marginLeft: 50, marginTop: 12, gap: 8 },
  highlight: { backgroundColor: "#2a2f3d", borderRadius: 8, marginHorizontal: -6, padding: 6 },
  avatar: { alignItems: "center", justifyContent: "center" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { color: "#a1a1a1", fontSize: 13, fontFamily: F.semibold },
  creatorTag: { color: C.accent, fontFamily: F.monoBold, fontSize: 11 },
  pinned: { color: "#8a8a8a", fontSize: 11, fontFamily: F.bold },
  body: { color: "#f1f1f1", fontSize: 15, lineHeight: 21, marginTop: 2 },
  mention: { color: "#a1a1a1", fontFamily: F.semibold },
  meta: { flexDirection: "row", alignItems: "center", gap: 18, marginTop: 6 },
  date: { color: "#8a8a8a", fontSize: 13 },
  replyBtn: { color: "#a1a1a1", fontSize: 13, fontFamily: F.bold },
  viewReplies: { flexDirection: "row", alignItems: "center", gap: 6, marginLeft: 50, marginTop: 10 },
  dash: { width: 28, height: 1, backgroundColor: "#4a4a4a", marginRight: 4 },
  viewRepliesText: { color: "#a1a1a1", fontSize: 13, fontFamily: F.semibold },
  replyingBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "#262626", paddingHorizontal: 16, paddingVertical: 8 },
  replying: { color: "#a1a1a1", fontSize: 13 },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: "#333" },
  inputPill: { flex: 1, flexDirection: "row", alignItems: "center", backgroundColor: C.raised, borderRadius: 22, paddingLeft: 16, paddingRight: 6, minHeight: 44 },
  input: { flex: 1, color: "#fff", fontFamily: F.regular, fontSize: 15, paddingVertical: 10, maxHeight: 120 },
  send: { backgroundColor: C.accent, width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
});
