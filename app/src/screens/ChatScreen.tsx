import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useRef, useState } from "react";
import * as ImagePicker from "expo-image-picker";
import { Alert, FlatList, Image, KeyboardAvoidingView, Modal, Pressable, StyleSheet, TextInput, View } from "react-native";
import { Avatar } from "../components/Avatar";
import { TagSuggestions, TagText, VideoReply } from "../components/Tags";
import { Loader } from "../components/Loader";
import { T } from "../components/T";
import { api, mediaUrl } from "../lib/api";
import type { Message } from "../lib/types";
import { C, F, R } from "../theme";

export type ChatPeer = { id: string; name: string; handle: string; color: string; avatar_url: string | null };

/** "Ask anyone": the group chat with every creator, where whoever fits the question best answers. */
export const ROOM: ChatPeer = { id: "room", name: "Ask anyone", handle: "the right creator answers", color: C.accent, avatar_url: null };

/** The room's picture: a group icon instead of a face. */
export function RoomAvatar({ size }: { size: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.accent, alignItems: "center", justifyContent: "center" }}>
      <Ionicons name="people" size={size * 0.5} color={C.onAccent} />
    </View>
  );
}
/** `upload`: the attached image as base64, kept until the server has it */
type Pending = Message & { clientId: string; upload?: string };
type Attachment = { uri: string; base64: string };

// a sent image is served from the PC; one still sending is a local file
const imageUri = (u: string) => (u.startsWith("/media/") ? mediaUrl(u) : u);

/**
 * Direct messages with one creator, or the "Ask anyone" room (peer ROOM), where each reply shows who answered.
 * Questions asked here count toward that topic's reviews.
 */
export function ChatScreen({ peer, top, bottom, onBack, onOpenProfile, onPlayVideo, onOpenChat }: {
  peer: ChatPeer; top: number; bottom: number; onBack: () => void; onOpenProfile: () => void; onPlayVideo: (id: number) => void;
  /** room only: tapping a creator's name continues with them in their own chat */
  onOpenChat?: (p: ChatPeer) => void;
}) {
  const room = peer.id === ROOM.id;
  const [items, setItems] = useState<Message[]>([]);
  const [outbox, setOutbox] = useState<Pending[]>([]);
  const [text, setText] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [attach, setAttach] = useState<Attachment | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const list = useRef<FlatList<Message>>(null);

  const load = useCallback(async () => {
    try {
      setItems(await api.messages(peer.id));
      setLoaded(true);
    } catch {}
  }, [peer.id]);

  // a message stays in the outbox (shown as pending) until the server has it; the client id makes retries safe
  const deliver = useCallback(async (m: Pending) => {
    try {
      await api.message(peer.id, m.body, m.clientId, m.upload);
      await load();
      setOutbox((o) => o.filter((x) => x.clientId !== m.clientId));
    } catch (e) {
      // the server refused it (an image it couldn't read): retrying won't help
      if (String(e).includes("400")) {
        setOutbox((o) => o.filter((x) => x.clientId !== m.clientId));
        Alert.alert("Couldn't send that", "The PC couldn't read the image. Try another one.");
      }
    }
  }, [peer.id, load]);
  const outboxRef = useRef<Pending[]>([]);
  outboxRef.current = outbox;

  // poll while open so the reply shows up (it takes a few seconds to write), and retry anything unsent
  useEffect(() => {
    load();
    const t = setInterval(() => {
      load();
      outboxRef.current.forEach(deliver);
    }, 3000);
    return () => clearInterval(t);
  }, [load, deliver]);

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

  const canSend = !!text.trim() || !!attach;
  const send = () => {
    const body = text.trim();
    if (!body && !attach) return;
    setText("");
    setAttach(null);
    const m: Pending = {
      id: -Date.now(), clientId: `${Date.now()}-${Math.random()}`, author: "me", body, created_at: new Date().toISOString(), pending: true,
      image: attach?.uri ?? null, upload: attach?.base64,
    };
    setOutbox((o) => [...o, m]);
    deliver(m);
  };

  const all = [...items, ...outbox];
  const waiting = all.length > 0 && all[all.length - 1].author === "me";
  const data = [...all].reverse(); // inverted list: newest at the bottom, keyboard-friendly

  return (
    <KeyboardAvoidingView behavior="height" style={styles.screen}>
      <View style={[styles.bar, { paddingTop: top + 6 }]}>
        <Pressable onPress={onBack} hitSlop={12}><Ionicons name="chevron-back" size={26} color={C.text} /></Pressable>
        <Pressable style={styles.peer} onPress={room ? undefined : onOpenProfile}>
          {room ? <RoomAvatar size={34} /> : <Avatar name={peer.name} color={peer.color} url={peer.avatar_url} size={34} />}
          <View>
            <T v="heading">{peer.name}</T>
            <T v="meta" style={{ fontSize: 11 }}>{peer.handle}</T>
          </View>
        </Pressable>
      </View>
      {!loaded ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Loader /></View>
      ) : (
        <FlatList
          ref={list}
          inverted
          data={data}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={{ padding: 14, gap: 8, flexGrow: 1 }}
          ListHeaderComponent={waiting ? <Typing color={peer.color} /> : undefined}
          ListFooterComponent={
            <View style={styles.intro}>
              {room ? <RoomAvatar size={72} /> : <Avatar name={peer.name} color={peer.color} url={peer.avatar_url} size={72} />}
              <T v="title" style={{ marginTop: 10 }}>{peer.name}</T>
              <T v="small" style={{ textAlign: "center", marginTop: 4 }}>
                {room
                  ? "Not sure who to ask? Ask here and the creator who knows the topic answers. @name picks someone yourself, and #video gets the answer as a short video."
                  : "Ask about anything: something from work, a podcast, docs, or one of the videos. Add #video to get the answer as a short video."}
              </T>
            </View>
          }
          renderItem={({ item: m }) => {
            const mine = m.author === "me";
            const who = room && !mine ? m.persona : null;
            return (
              <View style={[styles.msgRow, mine && { justifyContent: "flex-end" }, who && { gap: 8, alignItems: "flex-end" }]}>
                {who ? (
                  <Pressable onPress={() => onOpenChat?.(who)} hitSlop={6}>
                    <Avatar name={who.name} color={who.color} url={who.avatar_url} size={28} />
                  </Pressable>
                ) : null}
                <View style={[styles.bubble, mine ? styles.mine : styles.theirs, m.pending && { opacity: 0.6 }]}>
                  {who ? (
                    <Pressable onPress={() => onOpenChat?.(who)} hitSlop={4}>
                      <T style={[styles.name, { color: who.color }]}>{who.name}</T>
                    </Pressable>
                  ) : null}
                  {m.image ? (
                    <Pressable onPress={() => setViewing(imageUri(m.image!))}>
                      <Image source={{ uri: imageUri(m.image) }} style={[styles.photo, !!m.body && { marginBottom: 6 }]} resizeMode="cover" />
                    </Pressable>
                  ) : null}
                  {m.body ? (
                    <T v="body" color={mine ? C.onAccent : C.text}>
                      <TagText text={m.body} color={mine ? C.onAccent : C.text} tagColor={mine ? C.ink : C.accent} />
                    </T>
                  ) : null}
                  {m.answer_video ? <VideoReply video={m.answer_video} onPlay={onPlayVideo} /> : null}
                  {mine && m.concept ? <T style={styles.tag}>about {m.concept}</T> : null}
                </View>
              </View>
            );
          }}
        />
      )}
      <TagSuggestions text={text} onChange={setText} />
      {attach ? (
        <View style={styles.attached}>
          <Image source={{ uri: attach.uri }} style={styles.thumb} />
          <Pressable onPress={() => setAttach(null)} hitSlop={10} style={styles.unattach} accessibilityLabel="Remove image">
            <Ionicons name="close" size={14} color={C.text} />
          </Pressable>
        </View>
      ) : null}
      <View style={[styles.inputRow, { paddingBottom: bottom + 8 }]}>
        <Pressable onPress={chooseImage} hitSlop={8} style={styles.attach} accessibilityLabel="Attach an image">
          <Ionicons name="image-outline" size={24} color={C.muted} />
        </Pressable>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder={room ? "Ask anything…" : `Message ${peer.name}…`}
          placeholderTextColor={C.faint}
          multiline
        />
        <Pressable onPress={send} disabled={!canSend} style={[styles.send, !canSend && { opacity: 0.35 }]} hitSlop={6}>
          <Ionicons name="arrow-up" size={20} color={C.onAccent} />
        </Pressable>
      </View>
      <Modal visible={!!viewing} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <Pressable style={styles.viewer} onPress={() => setViewing(null)}>
          {viewing ? <Image source={{ uri: viewing }} style={StyleSheet.absoluteFill} resizeMode="contain" /> : null}
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function Typing({ color }: { color: string }) {
  return (
    <View style={styles.msgRow}>
      <View style={[styles.bubble, styles.theirs, { flexDirection: "row", gap: 5, paddingVertical: 14 }]}>
        {[0, 1, 2].map((i) => <View key={i} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color, opacity: 0.4 + i * 0.25 }} />)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.ink },
  bar: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingBottom: 10, borderBottomWidth: 1, borderColor: C.line },
  peer: { flexDirection: "row", alignItems: "center", gap: 10 },
  intro: { alignItems: "center", paddingVertical: 24, paddingHorizontal: 30 },
  msgRow: { flexDirection: "row" },
  bubble: { maxWidth: "82%", borderRadius: R.lg, paddingHorizontal: 14, paddingVertical: 10 },
  mine: { backgroundColor: C.accent, borderBottomRightRadius: 4 },
  theirs: { backgroundColor: C.raised, borderBottomLeftRadius: 4 },
  name: { fontFamily: F.bold, fontSize: 12, marginBottom: 2 },
  tag: { fontFamily: F.mono, fontSize: 10, color: C.onAccent, opacity: 0.6, marginTop: 4 },
  inputRow: { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 12, paddingTop: 8, borderTopWidth: 1, borderColor: C.line },
  input: { flex: 1, color: C.text, fontFamily: F.regular, fontSize: 15, backgroundColor: C.raised, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 10, maxHeight: 120 },
  attach: { height: 40, justifyContent: "center" },
  attached: { paddingHorizontal: 12, paddingTop: 8, flexDirection: "row" },
  thumb: { width: 64, height: 64, borderRadius: R.md },
  unattach: { position: "absolute", left: 66, top: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: C.raised, alignItems: "center", justifyContent: "center" },
  photo: { width: 220, height: 220, borderRadius: R.md, backgroundColor: C.line },
  viewer: { flex: 1, backgroundColor: "black" },
  send: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.accent, alignItems: "center", justifyContent: "center" },
});
