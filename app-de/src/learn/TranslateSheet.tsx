// The English for selected German text (from the selection bar), and a box to ask the tutor about it. The answer
// shows right here; it's also kept as a thread in the Fragen tab.
import { useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Pressable, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "../components/T";
import { api } from "../lib/api";
import { A, C, F, R, S } from "../theme";
import { DeText } from "./DeText";

const cache = new Map<string, string>();
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export function TranslateSheet({ text, ask: askFirst, onClose }: { text: string | null; ask?: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [en, setEn] = useState<string | "loading" | "failed">("loading");
  const [q, setQ] = useState("");
  const [talk, setTalk] = useState<{ me: string; tutor: string | null }[]>([]);
  const [thread, setThread] = useState<number | undefined>(undefined);
  const busy = talk.some((t) => t.tutor === null);
  useEffect(() => {
    if (!text) return;
    setTalk([]); setThread(undefined); setQ("");
    const hit = cache.get(text);
    if (hit) { setEn(hit); return; }
    setEn("loading");
    api.translate(text).then((r) => { cache.set(text, r.en); setEn(r.en); }).catch(() => setEn("failed"));
  }, [text]);
  if (!text) return null;
  const ask = async () => {
    const b = q.trim();
    if (!b || busy) return;
    setQ("");
    const i = talk.length;
    setTalk([...talk, { me: b, tutor: null }]);
    try {
      // into the one tutor thread (his request, 27 Dec), with the text it's about the first time
      const r = await api.frag({ main: true, body: thread ? b : `About this text: „${text}“\n${b}`, clientId: newId() });
      setThread(r.threadId);
      setTalk((t) => t.map((x, j) => (j === i ? { ...x, tutor: r.reply } : x)));
    } catch {
      setTalk((t) => t.map((x, j) => (j === i ? { ...x, tutor: "The tutor couldn't answer right now. Try again in a moment." } : x)));
    }
  };
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,.5)" }} onPress={onClose} />
        <View style={{ maxHeight: "80%", backgroundColor: C.surface, borderTopLeftRadius: R.lg, borderTopRightRadius: R.lg,
          paddingBottom: 12 + insets.bottom, borderTopWidth: 3, borderColor: A.word.fg }}>
          <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }} keyboardShouldPersistTaps="handled">
            <T v="meta" color={A.word.fg}>Übersetzung · translation</T>
            <DeText v="small">{text}</DeText>
            {en === "loading" ? (
              <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
                <ActivityIndicator color={A.word.fg} size="small" />
                <T v="small">Translating …</T>
              </View>
            ) : en === "failed" ? (
              <T v="small" color={C.bad}>Couldn&apos;t reach the PC to translate this.</T>
            ) : (
              <T style={{ fontSize: S.body, lineHeight: 26 }}>{en}</T>
            )}
            {talk.map((t, i) => (
              <View key={i} style={{ gap: 8 }}>
                <View style={{ alignSelf: "flex-end", maxWidth: "88%", padding: 10, borderRadius: R.md, backgroundColor: C.raised }}><T>{t.me}</T></View>
                {t.tutor === null ? <ActivityIndicator color={A.ask.fg} style={{ alignSelf: "flex-start" }} />
                  : <View style={{ alignSelf: "flex-start", maxWidth: "92%", padding: 10, borderRadius: R.md, backgroundColor: A.ask.bg }}><T>{t.tutor.replace(/\*\*?/g, "")}</T></View>}
              </View>
            ))}
          </ScrollView>
          <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16, alignItems: "flex-end" }}>
            <TextInput autoFocus={askFirst} value={q} onChangeText={setQ} placeholder="Frage dazu … (ask about this text)" placeholderTextColor={C.faint} multiline
              style={{ flex: 1, maxHeight: 110, minHeight: 46, borderRadius: R.md, backgroundColor: C.raised, color: C.text, fontFamily: F.regular,
                fontSize: S.body, lineHeight: 23, paddingHorizontal: 14, paddingVertical: 11 }} />
            <Pressable onPress={ask} disabled={!q.trim() || busy} style={{ width: 46, height: 46, borderRadius: R.md, backgroundColor: A.ask.fg,
              alignItems: "center", justifyContent: "center", opacity: !q.trim() || busy ? 0.4 : 1 }}>
              <T style={{ fontFamily: F.bold, fontSize: S.body, lineHeight: 23, color: C.ink }}>↑</T>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
