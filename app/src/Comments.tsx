import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "./api";
import type { Comment, VideoItem } from "./types";

type Props = { video: VideoItem | null; highlight?: number | null; onClose: () => void; onCount: (n: number) => void };

export function Comments({ video, highlight, onClose, onCount }: Props) {
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<Comment[]>([]);
  const [outbox, setOutbox] = useState<Comment[]>([]);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [offline, setOffline] = useState(false);
  const scroll = useRef<{ scrollTo: (o: { y: number; animated?: boolean }) => void; scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null);
  const positions = useRef(new Map<number, number>());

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

  const submit = () => {
    const body = text.trim();
    if (!body) return;
    setText("");
    send(body, replyTo?.id);
    setReplyTo(null);
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 300);
  };

  useEffect(() => {
    if (highlight && positions.current.has(highlight)) scroll.current?.scrollTo({ y: Math.max(0, positions.current.get(highlight)! - 120), animated: true });
  }, [highlight, items.length]);

  const all = [...items, ...outbox];
  const top = all.filter((c) => !c.parent_id);
  const children = (id: number) => all.filter((c) => c.parent_id === id);

  const row = (c: Comment, depth: number) => (
    <View
      key={c.id}
      onLayout={(e) => positions.current.set(c.id, e.nativeEvent.layout.y)}
      style={[styles.comment, depth > 0 && styles.reply, c.id === highlight && styles.highlight]}
    >
      <View style={styles.authorRow}>
        <View style={[styles.dot, { backgroundColor: c.persona?.color ?? "#7aa2ff" }]} />
        <Text style={styles.author}>{c.persona ? `${c.persona.name} ${c.persona.handle}` : "you"}</Text>
        {c.persona ? <Text style={styles.ai}>AI creator</Text> : null}
        {c.pending ? <Text style={styles.pending}>sending…</Text> : null}
      </View>
      <Text style={styles.body}>{c.body}</Text>
      {!c.pending ? (
        <Pressable onPress={() => setReplyTo(c)}>
          <Text style={styles.replyBtn}>reply</Text>
        </Pressable>
      ) : null}
      {children(c.id).map((r) => row(r, depth + 1))}
    </View>
  );

  return (
    <Modal visible={!!video} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={[styles.sheet, { paddingBottom: insets.bottom + 8 }]}>
        <View style={styles.header}>
          <Text style={styles.headerText}>{all.length} comments</Text>
          <Pressable onPress={onClose} hitSlop={10}><Text style={styles.close}>✕</Text></Pressable>
        </View>
        {offline ? <Text style={styles.offline}>Can't reach your PC. Comments will send when it's back.</Text> : null}
        <ScrollView ref={scroll as never} style={{ flex: 1 }} contentContainerStyle={{ padding: 14 }}>
          {top.length ? top.map((c) => row(c, 0)) : <Text style={styles.empty}>Ask anything you didn't get. The creators reply.</Text>}
        </ScrollView>
        {replyTo ? (
          <Pressable onPress={() => setReplyTo(null)}>
            <Text style={styles.replying}>replying to {replyTo.persona?.name ?? "yourself"} · tap to cancel</Text>
          </Pressable>
        ) : null}
        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            placeholder="Ask a question or answer the pinned one…"
            placeholderTextColor="#6f7690"
            multiline
          />
          <Pressable onPress={submit} style={styles.send}><Text style={styles.sendText}>Send</Text></Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 0.25 },
  sheet: { flex: 0.75, backgroundColor: "#121624", borderTopLeftRadius: 18, borderTopRightRadius: 18 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 14, borderBottomWidth: 1, borderColor: "#1f2537" },
  headerText: { color: "#fff", fontWeight: "800" },
  close: { color: "#9aa1b5", fontSize: 18 },
  offline: { color: "#ffb547", padding: 10, fontSize: 13 },
  empty: { color: "#6f7690", textAlign: "center", marginTop: 30 },
  comment: { marginBottom: 14 },
  reply: { marginLeft: 16, marginTop: 10, paddingLeft: 10, borderLeftWidth: 2, borderColor: "#262d42" },
  highlight: { backgroundColor: "#1d2a4d", borderRadius: 10, padding: 6 },
  authorRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  author: { color: "#c9cee0", fontWeight: "700", fontSize: 13 },
  ai: { color: "#6f7690", fontSize: 10, borderWidth: 1, borderColor: "#2c3347", borderRadius: 4, paddingHorizontal: 4 },
  pending: { color: "#ffb547", fontSize: 11 },
  body: { color: "#fff", fontSize: 15, lineHeight: 21, marginTop: 4 },
  replyBtn: { color: "#6f7690", fontSize: 12, marginTop: 4, fontWeight: "700" },
  replying: { color: "#7aa2ff", paddingHorizontal: 14, paddingBottom: 6, fontSize: 12 },
  inputRow: { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 12 },
  input: { flex: 1, color: "#fff", backgroundColor: "#1b2133", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, maxHeight: 120, fontSize: 15 },
  send: { backgroundColor: "#7aa2ff", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11 },
  sendText: { color: "#0b0f1a", fontWeight: "800" },
});
