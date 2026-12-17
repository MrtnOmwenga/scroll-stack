import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Animated, Dimensions, Image, Keyboard, PanResponder, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Avatar } from "../components/Avatar";
import { MicButton, RecordingBar, SpeakButton, useVoiceNote } from "../components/Voice";
import { TagSuggestions, TagText, VideoReply } from "../components/Tags";
import { Picture, isDrawing } from "../components/Picture";
import { T } from "../components/T";
import { C, F, R } from "../theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../lib/api";
import { ago } from "../lib/format";
import type { Comment, VideoItem } from "../lib/types";

type Props = { video: VideoItem | null; highlight?: number | null; onClose: () => void; onCount: (n: number) => void; onPlayVideo: (id: number) => void };

export function Comments({ video, highlight, onClose, onCount, onPlayVideo }: Props) {
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<Comment[]>([]);
  const [outbox, setOutbox] = useState<Comment[]>([]);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [attach, setAttach] = useState<{ uri: string; base64: string } | null>(null);
  const [offline, setOffline] = useState(false);
  const [open, setOpen] = useState<Set<number>>(new Set()); // threads with their replies shown
  const input = useRef<{ focus: () => void; blur: () => void } | null>(null);
  const scroll = useRef<{ scrollTo: (o: { y: number; animated?: boolean }) => void; scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null);
  const positions = useRef(new Map<number, number>());

  // pull the sheet down to close it, like TikTok: from anywhere when the list is at the top, or by the header
  const drag = useRef(new Animated.Value(0)).current;
  const scrollY = useRef(0);
  // the latest callbacks, for the PanResponder and the poll (both created once per open sheet)
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const countRef = useRef(onCount);
  countRef.current = onCount;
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
  // keyed on the id: the video object is replaced whenever its counts change, and that mustn't reset the sheet
  const videoId = video?.id;
  useEffect(() => {
    if (videoId == null) return;
    scrollY.current = 0;
    // slide up from below the screen
    drag.setValue(Dimensions.get("window").height);
    Animated.spring(drag, { toValue: 0, useNativeDriver: true, bounciness: 0, speed: 16 }).start();
  }, [videoId, drag]);

  // The sheet is drawn in the app's own window, edge to edge, so Android doesn't resize anything for the keyboard:
  // lift the input by the keyboard's height ourselves. (A <Modal> opens a separate window whose keyboard the app
  // never hears about, which left the input hidden behind it.)
  const [keyboard, setKeyboard] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (e) => setKeyboard(e.endCoordinates.height));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboard(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  const load = useCallback(async () => {
    if (!video) return;
    try {
      const c = await api.comments(video.id);
      setItems(c);
      countRef.current(c.length);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, [video?.id]);

  const outboxRef = useRef<Comment[]>([]);
  outboxRef.current = outbox;

  // poll while open so creator replies appear; also retry anything that failed to send
  useEffect(() => {
    if (!video) return;
    setItems([]);
    setOpen(new Set());
    load();
    const t = setInterval(async () => {
      await load();
      for (const p of outboxRef.current) send(p.body, p.parent_id ?? undefined, String(p.id), p.upload, p.image ?? undefined);
    }, 4000);
    return () => clearInterval(t);
  }, [video?.id]);

  const send = async (body: string, parentId?: number, clientId = `${Date.now()}-${Math.random()}`, upload?: string, localUri?: string) => {
    if (!video) return;
    try {
      await api.comment(video.id, body, clientId, parentId, upload);
      setOutbox((o) => o.filter((x) => String(x.id) !== clientId));
      load();
    } catch (e) {
      // the server refused it (an image it couldn't read): retrying won't help
      if (String(e).includes("400")) {
        setOutbox((o) => o.filter((x) => String(x.id) !== clientId));
        Alert.alert("Couldn't send that", "The PC couldn't read the image. Try another one.");
        return;
      }
      setOutbox((o) =>
        o.some((x) => String(x.id) === clientId)
          ? o
          : [...o, { id: clientId as unknown as number, parent_id: parentId ?? null, author: "me", body, created_at: new Date().toISOString(), persona: null, pending: true, image: localUri ?? null, upload }],
      );
    }
  };

  const pick = async (camera: boolean) => {
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.7, base64: true };
    if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return;
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const a = r.canceled ? null : r.assets[0];
    if (a?.base64) setAttach({ uri: a.uri, base64: a.base64 });
  };
  const chooseImage = () =>
    Alert.alert("Attach an image", "A screenshot, some code, a diagram or a photo of a whiteboard.", [
      { text: "Cancel", style: "cancel" },
      { text: "Camera", onPress: () => pick(true) },
      { text: "Photos", onPress: () => pick(false) },
    ]);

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

  const canSend = !!text.trim() || !!attach;
  const voice = useVoiceNote((t) => setText((cur) => (cur.trim() ? `${cur.trimEnd()} ${t}` : t)));
  const submit = () => {
    const body = text.trim();
    if (!body && !attach) return;
    const a = attach;
    setText("");
    setAttach(null);
    if (replyTo) setOpen((o) => new Set(o).add(rootOf(replyTo)));
    else setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 300);
    send(body, replyTo?.id, undefined, a?.base64, a?.uri);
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
            {/* "Creator" only for whoever made this video */}
            {c.author === video?.persona.id ? <T style={styles.creatorTag}>Creator</T> : null}
            {!isReply && c.author === video?.persona.id ? <T style={styles.pinned}>· Pinned</T> : null}
          </View>
          {/* long-press to select and copy */}
          {c.body || replyingTo ? <T style={styles.body} selectable>
            {replyingTo ? <T style={styles.mention}>@{replyingTo.persona?.name ?? "you"} </T> : null}
            <TagText text={c.body} />
          </T> : null}
          {c.image ? <Picture uri={c.image} width={200} ratio={isDrawing(c.image) ? 0.8 : 1} gap /> : null}
          {c.answer_video ? <VideoReply video={c.answer_video} onPlay={onPlayVideo} /> : null}
          <View style={styles.meta}>
            <T style={styles.date}>{c.pending ? "sending…" : ago(c.created_at)}</T>
            {!c.pending ? (
              <Pressable onPress={() => startReply(c)} hitSlop={8}>
                <T style={styles.replyBtn}>Reply</T>
              </Pressable>
            ) : null}
            {c.persona && c.body && !c.pending ? <SpeakButton kind="comment" id={c.id} /> : null}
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
            <Ionicons name={shown ? "chevron-up" : "chevron-down"} size={14} color={C.muted} />
          </Pressable>
        ) : null}
      </View>
    );
  };

  if (!video) return null;
  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <Animated.View style={[styles.sheet, { transform: [{ translateY: drag }] }]} {...pull.panHandlers}>
        <View style={{ flex: 1 }}>
          <View style={styles.grab} />
          <View style={styles.header}>
            <T style={styles.headerText}>{all.length} comments</T>
            <Pressable onPress={onClose} hitSlop={12} style={styles.closeBtn}>
              <Ionicons name="close" size={18} color={C.text} />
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
              <Pressable onPress={() => setReplyTo(null)} hitSlop={10}><Ionicons name="close" size={16} color={C.muted} /></Pressable>
            </View>
          ) : null}
          <TagSuggestions text={text} onChange={setText} />
          {attach ? (
            <View style={styles.attached}>
              <Image source={{ uri: attach.uri }} style={styles.thumb} />
              <Pressable onPress={() => setAttach(null)} hitSlop={10} style={styles.unattach} accessibilityLabel="Remove image">
                <Ionicons name="close" size={14} color={C.text} />
              </Pressable>
            </View>
          ) : null}
          <View style={[styles.inputRow, { paddingBottom: insets.bottom + 8 + keyboard }]}>
            <Pressable onPress={chooseImage} hitSlop={8} style={styles.attach} accessibilityLabel="Attach an image">
              <Ionicons name="image-outline" size={24} color={C.muted} />
            </Pressable>
            <View style={styles.inputPill}>
              <RecordingBar voice={voice} right={44} />
              <TextInput
                ref={input as never}
                style={styles.input}
                value={text}
                onChangeText={setText}
                placeholder={replyTo ? `Reply to ${replyTo.persona?.name ?? "yourself"}…` : "Add comment… #video for a video answer"}
                placeholderTextColor={C.faint}
                multiline
              />
              {/* Enter adds a new line; this button sends. Always shown, dimmed until there's text. */}
              {/* empty box: hold the mic to talk instead. Enter adds a new line; the arrow sends. */}
              {canSend ? (
                <Pressable onPress={submit} style={styles.send} hitSlop={8} accessibilityLabel="Send">
                  <Ionicons name="arrow-up" size={18} color={C.onAccent} />
                </Pressable>
              ) : (
                <MicButton voice={voice} />
              )}
            </View>
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

function YouAvatar({ size }: { size: number }) {
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: C.raised }]}>
      <Ionicons name="person" size={size * 0.5} color={C.muted} />
    </View>
  );
}

function CommentAvatar({ c, size }: { c: Comment; size: number }) {
  if (!c.persona) return <YouAvatar size={size} />;
  return <Avatar name={c.persona.name} color={c.persona.color} url={c.persona.avatar_url} size={size} />;
}

const styles = StyleSheet.create({
  backdrop: { flex: 0.3 },
  sheet: { flex: 0.7, backgroundColor: C.surface, borderTopLeftRadius: 14, borderTopRightRadius: 14 },
  grab: { alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: C.line, marginTop: 8 },
  header: { alignItems: "center", justifyContent: "center", paddingVertical: 14 },
  headerText: { color: C.text, fontFamily: F.bold, fontSize: 14 },
  closeBtn: { position: "absolute", right: 14, top: 10, width: 28, height: 28, borderRadius: 14, backgroundColor: C.raised, alignItems: "center", justifyContent: "center" },
  offline: { color: C.save, paddingHorizontal: 16, paddingBottom: 8, fontSize: 13 },
  empty: { color: C.muted, textAlign: "center", marginTop: 40 },
  thread: { marginTop: 14 },
  row: { flexDirection: "row", gap: 12 },
  replyRow: { marginLeft: 50, marginTop: 12, gap: 8 },
  highlight: { backgroundColor: C.line, borderRadius: 8, marginHorizontal: -6, padding: 6 },
  avatar: { alignItems: "center", justifyContent: "center" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { color: C.muted, fontSize: 13, fontFamily: F.semibold },
  creatorTag: { color: C.accent, fontFamily: F.monoBold, fontSize: 11 },
  pinned: { color: C.faint, fontSize: 11, fontFamily: F.bold },
  body: { color: C.text, fontSize: 15, lineHeight: 21, marginTop: 2 },
  mention: { color: C.muted, fontFamily: F.semibold },
  meta: { flexDirection: "row", alignItems: "center", gap: 18, marginTop: 6 },
  date: { color: C.faint, fontSize: 13 },
  replyBtn: { color: C.muted, fontSize: 13, fontFamily: F.bold },
  viewReplies: { flexDirection: "row", alignItems: "center", gap: 6, marginLeft: 50, marginTop: 10 },
  dash: { width: 28, height: 1, backgroundColor: C.line, marginRight: 4 },
  viewRepliesText: { color: C.muted, fontSize: 13, fontFamily: F.semibold },
  replyingBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: C.raised, paddingHorizontal: 16, paddingVertical: 8 },
  replying: { color: C.muted, fontSize: 13 },
  attach: { height: 44, justifyContent: "center" },
  attached: { paddingHorizontal: 14, paddingTop: 8, flexDirection: "row" },
  thumb: { width: 64, height: 64, borderRadius: R.md },
  unattach: { position: "absolute", left: 68, top: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: C.raised, alignItems: "center", justifyContent: "center" },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.line },
  inputPill: { flex: 1, flexDirection: "row", alignItems: "center", backgroundColor: C.raised, borderRadius: 22, paddingLeft: 16, paddingRight: 6, minHeight: 44 },
  input: { flex: 1, color: C.text, fontFamily: F.regular, fontSize: 15, paddingVertical: 10, maxHeight: 120 },
  send: { backgroundColor: C.accent, width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
});
