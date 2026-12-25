// Lernen: one card at a time, in rounds of a few cards. Opening the app goes straight to a card: no menu, no choice
// to make (Scroll Stack decision 002: an app that asks for effort on every open stops being opened).
//   - Under each card: "Hä?" (didn't get it: one tap, the tutor re-explains and the card comes back later),
//     "Später" (skip it, no penalty) and "? Frag" (ask the tutor).
//   - After an answer: right/wrong, the right answer and a one-line reason, then Weiter.
//   - A round in progress is saved after every card, so closing the app mid-round costs nothing.
//   - After a round: "Runde fertig ✓", then another round with one tap. No streaks, no daily goal.
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from "react-native";
import { Button } from "../components/Button";
import { T } from "../components/T";
import { api } from "../lib/api";
import { clearRound, flush, saveRound, savedRound } from "../lib/offline";
import { stop } from "../lib/sound";
import { cardLines, isGraded, type Card, type Chip, type Round, type Served } from "../lib/types";
import { C, F, R } from "../theme";
import { CardView } from "./cards";
import { FragSheet } from "./FragSheet";
import { SceneHeader } from "./SceneHeader";

type Result = { correct: boolean; given?: string; note?: string };

export function LearnScreen({ active }: { active: boolean }) {
  const [round, setRound] = useState<Round | null>(null);
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState({ right: 0, graded: 0 });
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [frag, setFrag] = useState<{ chip?: Chip } | null>(null);
  const [haeCards, setHaeCards] = useState<Set<string>>(new Set());
  const scroll = useRef<ScrollViewInstance>(null);

  const load = useCallback(async (mode: "normal" | "review" | "more" = "normal") => {
    setLoading(true);
    setError(null);
    await flush(); // send waiting answers first, so the server's mix knows about them
    try {
      const r = await api.next(mode);
      setRound(r); setIdx(0); setScore({ right: 0, graded: 0 }); setResult(null);
      if (r.cards.length) saveRound({ round: r, idx: 0, right: 0, graded: 0 });
    } catch {
      setError("Keine Verbindung zum PC. Is Tailscale on?");
    } finally {
      setLoading(false);
    }
  }, []);

  // open on the saved round if there is one, else fetch
  useEffect(() => {
    const s = savedRound();
    if (s) { setRound(s.round); setIdx(s.idx); setScore({ right: s.right, graded: s.graded }); }
    else load();
  }, [load]);

  useEffect(() => { if (!active) stop(); }, [active]);

  const card: Served | undefined = round?.cards[idx];
  const finished = !!round && round.kind !== "done" && idx >= round.cards.length;

  const answer = (correct: boolean, given?: string, note?: string) => {
    if (!round || !card || result) return;
    setResult({ correct, given, note });
    const s = { right: score.right + (correct ? 1 : 0), graded: score.graded + 1 };
    setScore(s);
    const { prompt, correct: correctAnswer } = cardLines(card);
    api.answer({ cardId: card.id, roundId: round.id, kind: card.meta.kind, concept: card.concept, correct, given, prompt,
      correctAnswer, mistakeId: card.meta.mistakeId, pool: card.meta.pool });
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 80);
  };

  const advance = () => {
    if (!round) return;
    stop();
    const n = idx + 1;
    setIdx(n); setResult(null);
    scroll.current?.scrollTo({ y: 0, animated: false });
    if (n >= round.cards.length) {
      clearRound();
      api.roundDone(round.id, round.kind);
    } else saveRound({ round, idx: n, right: score.right, graded: score.graded });
  };

  /** practice cards from "Mehr üben" join the round right after the current card */
  const addCards = (cards: Card[]) => {
    if (!round) return;
    const extra: Served[] = cards.map((c) => ({ ...c, meta: { kind: "practice", pool: true } }) as Served);
    const r = { ...round, cards: [...round.cards.slice(0, idx + 1), ...extra, ...round.cards.slice(idx + 1)] };
    setRound(r);
    saveRound({ round: r, idx, right: score.right, graded: score.graded });
  };

  if (!round) {
    return (
      <View style={styles.center}>
        {error ? (
          <>
            <T v="body" style={{ textAlign: "center" }}>{error}</T>
            <Button label="Nochmal" onPress={() => load()} style={{ marginTop: 16 }} />
          </>
        ) : <T v="label">Lädt …</T>}
      </View>
    );
  }

  if (round.kind === "done" || finished) {
    const done = round.kind === "done";
    return (
      <View style={styles.center}>
        <T v="display" style={{ textAlign: "center" }}>{done ? "Alles erledigt 🎉" : "Runde fertig ✓"}</T>
        {!done && score.graded > 0 ? <T v="body" color={C.muted} style={{ marginTop: 8 }}>{score.right} von {score.graded} richtig</T> : null}
        {done ? <T v="body" color={C.muted} style={{ marginTop: 8, textAlign: "center" }}>Nothing due and no new rounds yet. Gut gemacht!</T> : null}
        <View style={{ height: 28 }} />
        <Button label={loading ? "…" : done ? "Nochmal schauen" : "Weiter"} onPress={() => load()} disabled={loading} style={{ alignSelf: "stretch" }} />
        {error ? <T v="small" color={C.bad} style={{ marginTop: 10 }}>{error}</T> : null}
        <View style={{ flexDirection: "row", gap: 20, marginTop: 22 }}>
          <Pressable onPress={() => load("review")} disabled={loading}><T v="meta">Nur Wiederholung</T></Pressable>
          <Pressable onPress={() => load("more")} disabled={loading}><T v="meta">Mehr Neues</T></Pressable>
        </View>
        <T v="meta" color={C.faint} style={{ marginTop: 26 }}>Or just close the app. That&apos;s fine too.</T>
      </View>
    );
  }

  const graded = isGraded(card!);
  const kindLabel = card!.meta.kind === "new" ? null : card!.meta.kind === "mistake" || card!.meta.kind === "redo" ? "Nochmal" : "Wiederholung";
  return (
    <View style={{ flex: 1 }}>
      <View style={styles.top}>
        <View style={styles.bar}>
          {round.cards.map((_, i) => (
            <View key={i} style={[styles.seg, { backgroundColor: i < idx ? C.accent : i === idx ? C.muted : C.line }]} />
          ))}
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 8 }}>
          <T v="meta" numberOfLines={1} style={{ flex: 1 }}>{round.title}</T>
          {kindLabel ? <T v="meta" color={C.accent}>{kindLabel}</T> : null}
        </View>
      </View>
      {round.scene ? <SceneHeader key={round.id} scene={round.scene} /> : null}
      <ScrollView ref={scroll} contentContainerStyle={{ padding: 20, paddingBottom: 40, gap: 20 }} keyboardShouldPersistTaps="handled">
        <CardView key={`${round.id}-${idx}-${card!.id}`} card={card!} done={!!result} onAnswer={answer} />
        {result ? (
          <View style={[styles.feedback, { backgroundColor: result.correct ? C.goodSoft : C.badSoft, borderColor: result.correct ? C.good : C.bad }]}>
            <T v="heading" color={result.correct ? C.good : C.bad}>{result.correct ? "Richtig!" : "Nicht ganz"}</T>
            {!result.correct && !["mcq", "clip", "read", "pattern", "match", "gap", "tiles"].includes(card!.type)
              ? <T>Richtig: <T style={{ fontFamily: F.semibold }}>{cardLines(card!).correct}</T></T> : null}
            {result.note ? <T>{result.note}</T> : null}
            {card!.explain ? <T color={C.muted}>{card!.explain}</T> : null}
          </View>
        ) : null}
      </ScrollView>
      <View style={styles.actions}>
        {result || !graded ? (
          <>
            <Pressable onPress={() => setFrag({ chip: result && !result.correct ? "warum" : undefined })} style={styles.small} hitSlop={6}>
              <T v="meta">{result && !result.correct ? "Warum?" : "? Frag"}</T>
            </Pressable>
            <Button label="Weiter" onPress={advance} style={{ flex: 1 }} />
          </>
        ) : (
          <>
            <Pressable onPress={() => { setHaeCards(new Set(haeCards).add(card!.id)); setFrag({ chip: "hae" }); }}
              disabled={haeCards.has(card!.id)} style={[styles.small, haeCards.has(card!.id) && { opacity: 0.4 }]}>
              <T v="meta">Hä?</T>
            </Pressable>
            <Pressable onPress={advance} style={styles.small}><T v="meta">Später</T></Pressable>
            <View style={{ flex: 1 }} />
            <Pressable onPress={() => setFrag({})} style={[styles.small, { flexDirection: "row", gap: 6 }]}>
              <Ionicons name="chatbubble-ellipses-outline" size={15} color={C.muted} />
              <T v="meta">Frag</T>
            </Pressable>
          </>
        )}
      </View>
      <FragSheet open={!!frag} cardId={card!.id} firstChip={frag?.chip} onClose={() => setFrag(null)} onCards={addCards} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28 },
  top: { paddingHorizontal: 20, paddingTop: 10 },
  bar: { flexDirection: "row", gap: 4 },
  seg: { flex: 1, height: 4, borderRadius: 2 },
  feedback: { borderWidth: 1, borderRadius: R.md, padding: 14, gap: 6 },
  actions: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderColor: C.line },
  small: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: R.md, backgroundColor: C.raised, alignItems: "center" },
});
