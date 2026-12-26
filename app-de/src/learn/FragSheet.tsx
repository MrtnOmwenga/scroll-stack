// "? Frag": a chat with the tutor about the card you're on (or a general question from the Fragen tab).
// Chips do the common things in one tap; "Mehr üben" returns practice cards that join the current round.
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "../components/T";
import { api } from "../lib/api";
import type { Card, Chip } from "../lib/types";
import { C, F, R } from "../theme";
import { DeText } from "./DeText";

type Turn = { author: "me" | "tutor"; body: string };

const CHIPS: { chip: Chip; label: string; en: string }[] = [
  { chip: "anders", label: "Anders erklären", en: "explain differently" },
  { chip: "warum", label: "Warum?", en: "why?" },
  { chip: "schwer", label: "Zu schwer", en: "too hard" },
  { chip: "mehr", label: "Mehr üben", en: "more practice" },
  { chip: "laptop", label: "Für den Laptop", en: "save for the laptop" },
];
const CHIP_SAID: Record<Chip, string> = {
  anders: "Anders erklären, bitte.", warum: "Warum ist das so?", schwer: "Das ist zu schwer für mich.",
  mehr: "Mehr Übungen, bitte.", laptop: "Für die Laptop-Session merken.", hae: "Hä? Das verstehe ich nicht.",
};

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export function FragSheet({ open, cardId, threadId: startThread, firstChip, onClose, onCards }: {
  open: boolean; cardId?: string; threadId?: number; firstChip?: Chip; onClose: () => void; onCards?: (cards: Card[]) => void;
}) {
  const insets = useSafeAreaInsets();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [threadId, setThreadId] = useState<number | undefined>(startThread);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const sentFirst = useRef(false);

  useEffect(() => {
    if (!open) return;
    setTurns([]); setThreadId(startThread); setError(null); setText(""); sentFirst.current = false;
    if (startThread) api.thread(startThread).then((m) => setTurns(m.map((x) => ({ author: x.author, body: x.body })))).catch(() => {});
  }, [open, startThread, cardId]);

  const ask = async (o: { body?: string; chip?: Chip }) => {
    if (busy) return;
    setError(null);
    setTurns((t) => [...t, { author: "me", body: o.body ?? CHIP_SAID[o.chip!] }]);
    setBusy(true);
    try {
      const r = await api.frag({ threadId, cardId, body: o.body, chip: o.chip, clientId: newId() });
      setThreadId(r.threadId);
      setTurns((t) => [...t, { author: "tutor", body: r.reply + (r.cards.length ? `\n\n(${r.cards.length} Übungen kommen gleich in deiner Runde.)` : "") }]);
      if (r.cards.length) onCards?.(r.cards);
    } catch (e) {
      setError(e instanceof Error && e.message.length > 6 ? e.message : "No connection to the PC. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (open && firstChip && !sentFirst.current) { sentFirst.current = true; ask({ chip: firstChip }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the sheet opens with a chip
  }, [open, firstChip]);

  useEffect(() => { setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50); }, [turns, busy]);

  const send = () => { const b = text.trim(); if (b) { setText(""); ask({ body: b }); } };

  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Pressable style={{ flex: 0.25 }} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: 10 + insets.bottom }]}>
          <View style={styles.head}>
            <T v="title">Frag</T>
            <Pressable onPress={onClose} hitSlop={12}><Ionicons name="close" size={26} color={C.muted} /></Pressable>
          </View>
          <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ gap: 10, paddingVertical: 8 }}>
            {turns.length === 0 && !busy ? <T v="small">Ask anything about this card, in English or German, or tap a button below.</T> : null}
            {turns.map((t, i) => (
              <View key={i} style={[styles.bubble, t.author === "me" ? styles.me : styles.tutor]}>
                {t.author === "tutor" ? <Rich text={t.body} /> : <T>{t.body}</T>}
              </View>
            ))}
            {busy ? <ActivityIndicator color={C.accent} style={{ alignSelf: "flex-start", margin: 8 }} /> : null}
            {error ? <T v="small" color={C.bad}>{error}</T> : null}
          </ScrollView>
          {/* flexGrow 0: a horizontal ScrollView in a column otherwise takes all free height (tall pill chips, bug 26 Dec) */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }}
            contentContainerStyle={{ gap: 8, paddingVertical: 8, alignItems: "center" }} keyboardShouldPersistTaps="handled">
            {CHIPS.filter((c) => cardId || c.chip === "laptop").map((c) => (
              <Pressable key={c.chip} onPress={() => ask({ chip: c.chip })} disabled={busy} style={styles.chip}>
                <T v="small" color={C.text}>{c.label}</T>
                <T style={{ fontSize: 10, lineHeight: 12, color: C.faint }}>{c.en}</T>
              </Pressable>
            ))}
          </ScrollView>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
            <TextInput value={text} onChangeText={setText} placeholder="Deine Frage …" placeholderTextColor={C.faint} multiline style={styles.input} />
            <Pressable onPress={send} disabled={!text.trim() || busy} style={[styles.send, (!text.trim() || busy) && { opacity: 0.4 }]}>
              <Ionicons name="arrow-up" size={22} color={C.onAccent} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Tutor text: *italics* for German examples (tappable), **bold** kept as bold; plain lines otherwise. */
function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/);
  return (
    <T>
      {parts.map((p, i) =>
        p.startsWith("**") ? <T key={i} style={{ fontFamily: F.bold }}>{p.slice(2, -2)}</T>
        : p.startsWith("*") && p.length > 2 ? <DeText key={i} inline style={{ fontStyle: "italic" }} color={C.accent}>{p.slice(1, -1)}</DeText>
        : p,
      )}
    </T>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: C.ink, borderTopLeftRadius: R.lg, borderTopRightRadius: R.lg, borderTopWidth: 1, borderColor: C.line, paddingHorizontal: 16 },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 14 },
  bubble: { borderRadius: R.md, padding: 12, maxWidth: "88%" },
  me: { alignSelf: "flex-end", backgroundColor: C.raised },
  tutor: { alignSelf: "flex-start", backgroundColor: C.surface, borderWidth: 1, borderColor: C.line },
  chip: { borderWidth: 1, borderColor: C.line, borderRadius: R.pill, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: C.surface, alignItems: "center", alignSelf: "center" },
  input: { flex: 1, maxHeight: 120, minHeight: 46, borderRadius: R.md, backgroundColor: C.raised, color: C.text, fontFamily: F.regular, fontSize: 16,
    paddingHorizontal: 14, paddingVertical: 11 },
  send: { width: 46, height: 46, borderRadius: R.md, backgroundColor: C.accent, alignItems: "center", justifyContent: "center" },
});
