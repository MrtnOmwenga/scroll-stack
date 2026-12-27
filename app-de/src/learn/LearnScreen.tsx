// A round of cards, opened from the home screen (Start). The first step of a book section starts with a short intro
// (the section's goals, how long); then one card at a time; at the end a summary with what comes next
// and how long it takes, so you can decide to go on or stop. × goes back home at any time: the round is saved after
// every card, so nothing is lost.
//   - Under each card: "Hä?" (didn't get it: the tutor re-explains and the card comes back later), "Später" (skip, no
//     penalty) and "Frag" (ask the tutor).
//   - After an answer: right/wrong with a small sound and animation, the right answer and a one-line reason, then Weiter.
//   - No streaks, no daily goal. "In a row" only counts inside one round.
import { Ionicons } from "@expo/vector-icons";
import { WordPic } from "../components/WordPic";
import { picsIn } from "../lib/words";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Easing, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from "react-native";
import { Button } from "../components/Button";
import { Confetti } from "../components/Confetti";
import { T } from "../components/T";
import { api } from "../lib/api";
import { homeData, markDone, offlineRound, syncBundle } from "../lib/bundle";
import { pcDown, reachable } from "../lib/net";
import { clearRound, flush, saveRound, savedRound } from "../lib/offline";
import { sfx } from "../lib/sfx";
import { stop } from "../lib/sound";
import { cardLines, isGraded, type Card, type Chip, type Home, type Mode, type Round, type Served } from "../lib/types";
import { A, C, F, R } from "../theme";
import { CardView } from "./cards";
import { SelectionCtx } from "./DeText";
import { FragSheet } from "./FragSheet";
import { SceneHeader } from "./SceneHeader";

type Result = { correct: boolean; given?: string; note?: string };
const RIGHT = ["Richtig!", "Genau!", "Super!", "Stark!", "Perfekt!", "Klasse!", "Sehr gut!"];
const WRONG = ["Nicht ganz", "Fast!", "Knapp daneben", "Noch nicht ganz"];
const pick = (xs: string[]) => xs[Math.floor(Math.random() * xs.length)];

export function LearnScreen({ active, start, onExit }: { active: boolean; start: Mode | "resume"; onExit: () => void }) {
  const [round, setRound] = useState<Round | null>(null);
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState({ right: 0, graded: 0 });
  const [result, setResult] = useState<Result | null>(null);
  const [praise, setPraise] = useState("");
  const [inARow, setInARow] = useState(0);
  const [missed, setMissed] = useState<{ prompt: string; correct: string }[]>([]);
  const [intro, setIntro] = useState(false);
  const [after, setAfter] = useState<Home | null | "loading">(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [frag, setFrag] = useState<{ chip?: Chip } | null>(null);
  const [haeCards, setHaeCards] = useState<Set<string>>(new Set());
  const scroll = useRef<ScrollViewInstance>(null);
  const { setSel } = useContext(SelectionCtx);
  const pop = useRef(new Animated.Value(0)).current;
  const shake = useRef(new Animated.Value(0)).current;

  const begin = useCallback((r: Round, i = 0, s = { right: 0, graded: 0 }) => {
    setRound(r); setIdx(i); setScore(s); setResult(null); setMissed([]); setInARow(0); setAfter(null);
    // the intro page only where it adds something: the first step of a section, with its goals (his feedback 26 Dec:
    // otherwise Home already shows the step, its length and its cards)
    setIntro(i === 0 && r.kind === "new" && !!r.step?.goals.length);
  }, []);

  const load = useCallback(async (mode: Mode) => {
    setLoading(true);
    setError(null);
    let r: Round | null = null;
    // the PC when it answers the 4 s ping, else the offline bundle
    if (await reachable()) {
      await flush(); // send waiting answers first, so the server's mix knows about them
      r = await api.next(mode).catch(() => null);
    }
    r ??= offlineRound(mode);
    if (r) {
      begin(r);
      if (r.cards.length) saveRound({ round: r, idx: 0, right: 0, graded: 0 });
    } else {
      setError("Keine Verbindung zum PC und noch kein Offline-Paket. Is Tailscale on?");
    }
    setLoading(false);
  }, [begin]);

  useEffect(() => {
    const s = start === "resume" ? savedRound() : null;
    if (s) begin(s.round, s.idx, { right: s.right, graded: s.graded });
    else load(start === "resume" ? "normal" : start);
  }, [start, load, begin]);

  useEffect(() => { if (!active) stop(); }, [active]);

  const card: Served | undefined = round?.cards[idx];
  const finished = !!round && round.kind !== "done" && idx >= round.cards.length;

  // the end of a round: tell the PC, then ask what's next (and how long it takes)
  useEffect(() => {
    if (!finished || !round || after) return;
    setAfter("loading");
    sfx("done");
    clearRound();
    markDone(round); // the offline bundle won't serve it again
    const sent = api.roundDone(round.id, round.kind);
    // with the PC off, don't wait for the post to time out: it's in the outbox either way
    (pcDown() ? Promise.resolve() : sent).then(() => homeData()).then((h) => setAfter(h.home)).catch(() => setAfter(null))
      .finally(() => { syncBundle(); });
  }, [finished, round, after]);

  const answer = (correct: boolean, given?: string, note?: string) => {
    if (!round || !card || result) return;
    setResult({ correct, given, note });
    setPraise(pick(correct ? RIGHT : WRONG));
    setInARow(correct ? inARow + 1 : 0);
    const s = { right: score.right + (correct ? 1 : 0), graded: score.graded + 1 };
    setScore(s);
    const { prompt, correct: correctAnswer } = cardLines(card);
    if (!correct) setMissed([...missed, { prompt, correct: correctAnswer }]);
    api.answer({ cardId: card.id, roundId: round.id, kind: card.meta.kind, concept: card.concept, correct, given, prompt,
      correctAnswer, mistakeId: card.meta.mistakeId, pool: card.meta.pool });
    sfx(correct ? "right" : "wrong");
    pop.setValue(0);
    Animated.spring(pop, { toValue: 1, friction: 5, tension: 120, useNativeDriver: true }).start();
    if (!correct) {
      shake.setValue(0);
      Animated.timing(shake, { toValue: 1, duration: 380, easing: Easing.linear, useNativeDriver: true }).start();
    }
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 120);
  };

  const advance = () => {
    if (!round) return;
    stop();
    setSel(null);
    const n = idx + 1;
    setIdx(n); setResult(null);
    scroll.current?.scrollTo({ y: 0, animated: false });
    if (n < round.cards.length) saveRound({ round, idx: n, right: score.right, graded: score.graded });
  };

  /** practice cards from "Mehr üben" join the round right after the current card */
  const addCards = (cards: Card[]) => {
    if (!round) return;
    const extra: Served[] = cards.map((c) => ({ ...c, meta: { kind: "practice", pool: true } }) as Served);
    const r = { ...round, cards: [...round.cards.slice(0, idx + 1), ...extra, ...round.cards.slice(idx + 1)] };
    setRound(r);
    saveRound({ round: r, idx, right: score.right, graded: score.graded });
  };

  const close = () => { stop(); setSel(null); onExit(); };
  const xButton = (
    <Pressable onPress={close} hitSlop={10} accessibilityLabel="Zur Startseite" style={{ width: 40, height: 40, justifyContent: "center" }}>
      <Ionicons name="close" size={26} color={C.muted} />
    </Pressable>
  );

  if (!round) {
    return (
      <View style={{ flex: 1 }}>
        <View style={styles.head}>{xButton}</View>
        <View style={styles.center}>
          {error ? (
            <>
              <T v="body" style={{ textAlign: "center" }}>{error}</T>
              <Button label="Nochmal" en="try again" onPress={() => load(start === "resume" ? "normal" : start)} style={{ marginTop: 16 }} />
            </>
          ) : <ActivityIndicator color={C.accent} size="large" />}
        </View>
      </View>
    );
  }

  // nothing to do at all
  if (round.kind === "done") {
    return (
      <View style={{ flex: 1 }}>
        <View style={styles.head}>{xButton}</View>
        <View style={styles.center}>
          <T style={{ fontSize: 54 }}>🌴</T>
          <T v="display" style={{ textAlign: "center", marginTop: 8 }}>Alles erledigt</T>
          <T v="body" color={C.muted} style={{ marginTop: 8, textAlign: "center" }}>Nothing due and no new steps yet. Gut gemacht!</T>
          <Button label="Zur Startseite" en="back home" onPress={close} style={{ alignSelf: "stretch", marginTop: 28 }} />
        </View>
      </View>
    );
  }

  // the intro of a new step: what it is and what it asks of you
  if (intro && round.step) {
    const st = round.step;
    return (
      <View style={{ flex: 1 }}>
        <View style={styles.head}>{xButton}<T v="meta" style={{ flex: 1 }}>Lektion {st.lesson} · Teil {st.section}</T></View>
        <ScrollView contentContainerStyle={{ padding: 24, gap: 18 }}>
          <T v="meta" color={C.accent}>{st.sectionTitle} · Schritt {st.no} von {st.of}</T>
          <T v="display" style={{ fontSize: 34, lineHeight: 39 }}>{st.title}</T>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            <Pill text={st.label} accent />
            <Pill text={`ca. ${round.minutes ?? st.minutes} Min.`} />
            <Pill text={`${round.cards.length} Karten`} />
          </View>
          {st.goals.length ? (
            <View style={{ padding: 16, borderRadius: R.lg, backgroundColor: C.surface, gap: 8 }}>
              <T v="heading">In Teil {st.section} lernst du</T>
              <T v="meta" color={C.faint}>In part {st.section} you&apos;ll learn to</T>
              {st.goals.map((g, i) => <T key={i}>• {g}</T>)}
            </View>
          ) : null}
          {round.scene ? (
            <View style={{ padding: 16, borderRadius: R.lg, backgroundColor: C.surface, gap: 4 }}>
              <T v="meta">Die Situation</T>
              <T v="heading">{round.scene.title}</T>
              <T v="small">It stays pinned at the top of every card, so you can always read it again.</T>
            </View>
          ) : null}
          <View style={{ padding: 14, borderRadius: R.lg, backgroundColor: A.word.bg, gap: 4 }}>
            <T v="heading" color={A.word.fg}>Tipp</T>
            <T>Tap a German word for its meaning. Hold a word to select it: stretch it to the sentence, then translate it or ask about it.</T>
          </View>
        </ScrollView>
        <View style={styles.actions}>
          <Button label="Los geht's" en="let's go" onPress={() => setIntro(false)} style={{ flex: 1 }} />
        </View>
      </View>
    );
  }

  if (finished) {
    const isStep = round.kind === "new" && !!round.step;
    const h = after && after !== "loading" ? after : null;
    const lastOfSection = isStep && round.step!.no === round.step!.of;
    return (
      <View style={{ flex: 1 }}>
        <View style={styles.head}>{xButton}</View>
        <ScrollView contentContainerStyle={{ padding: 24, gap: 18 }}>
          <T style={{ fontSize: 54, textAlign: "center" }}>{score.graded && score.right === score.graded ? "🏆" : lastOfSection ? "🎉" : "✨"}</T>
          <T v="display" style={{ textAlign: "center" }}>
            {lastOfSection ? `Teil ${round.step!.section} geschafft!` : isStep ? "Schritt geschafft!" : "Runde fertig!"}
          </T>
          {score.graded > 0 ? <T v="body" color={C.muted} style={{ textAlign: "center" }}>{score.right} von {score.graded} richtig</T> : null}
          {missed.length ? (
            <View style={{ padding: 16, borderRadius: R.lg, backgroundColor: C.surface, gap: 8 }}>
              <T v="heading">Zum Wiederholen</T>
              <T v="meta" color={C.faint}>to review</T>
              {missed.slice(0, 4).map((m, i) => <T key={i} style={{ fontFamily: F.semibold }}>{m.correct}</T>)}
              <T v="meta" color={C.faint}>Comes back in your reviews.</T>
            </View>
          ) : null}
          {after === "loading" ? <ActivityIndicator color={C.accent} /> : null}
          {h?.next ? (
            <View style={{ padding: 16, borderRadius: R.lg, backgroundColor: C.surface, gap: 4 }}>
              <T v="meta">Als Nächstes · next up</T>
              <T v="heading">{h.next.title}</T>
              <T v="small">Teil {h.next.section} · {h.next.label} · ca. {h.next.minutes} Min. · {h.next.cards} Karten</T>
            </View>
          ) : null}
        </ScrollView>
        <View style={[styles.actions, { flexDirection: "column", alignItems: "stretch" }]}>
          {h?.next ? <Button label={`Weiter: ${h.next.title}`} en={`next step · about ${h.next.minutes} min`} onPress={() => load("new")} disabled={loading} /> : null}
          <View style={{ flexDirection: "row", gap: 10 }}>
            {h && h.reviews.due > 0 ? <Button label={`Wiederholen (${h.reviews.due})`} en="review" kind="secondary" onPress={() => load("review")} disabled={loading} style={{ flex: 1 }} /> : null}
            <Button label="Startseite" en="home" kind="secondary" onPress={close} style={{ flex: 1 }} />
          </View>
          {error ? <T v="small" color={C.bad}>{error}</T> : null}
        </View>
        <Confetti />
      </View>
    );
  }

  const graded = isGraded(card!);
  const kindLabel = card!.meta.kind === "new" ? null : card!.meta.kind === "mistake" || card!.meta.kind === "redo" ? "Nochmal" : "Wiederholung";
  const showModel = result && !result.correct && !["mcq", "clip", "read", "pattern", "match", "gap", "tiles"].includes(card!.type)
    && !(card!.type === "type" && card!.long);
  return (
    <View style={{ flex: 1 }}>
      <View style={styles.head}>
        {xButton}
        <View style={{ flex: 1, gap: 6 }}>
          <View style={styles.bar}>
            {round.cards.map((_, i) => (
              <View key={i} style={[styles.seg, { backgroundColor: i < idx ? C.accent : i === idx ? C.muted : C.line }]} />
            ))}
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <T v="meta" numberOfLines={1} style={{ flex: 1 }}>{round.step ? `${round.step.label} · ` : ""}{round.title}</T>
            {kindLabel ? <T v="meta" color={C.accent}>{kindLabel}</T> : null}
          </View>
        </View>
      </View>
      {round.scene ? <SceneHeader key={round.id} scene={round.scene} /> : null}
      <ScrollView ref={scroll} contentContainerStyle={{ padding: 20, paddingBottom: 40, gap: 20 }} keyboardShouldPersistTaps="handled">
        <Animated.View style={{ transform: [{ translateX: shake.interpolate({ inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1], outputRange: [0, -10, 8, -6, 3, 0] }) }] }}>
          <CardView key={`${round.id}-${idx}-${card!.id}`} card={card!} done={!!result} onAnswer={answer} />
        </Animated.View>
        {result ? (
          <Animated.View style={[styles.feedback, { backgroundColor: result.correct ? C.goodSoft : C.badSoft, borderColor: result.correct ? C.good : C.bad,
            opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons name={result.correct ? "checkmark-circle" : "close-circle"} size={24} color={result.correct ? C.good : C.bad} />
              <T v="title" color={result.correct ? C.good : C.bad} style={{ flex: 1 }}>{praise}</T>
              {result.correct && inARow >= 3 ? <T v="meta" color={C.good}>{inARow} in Folge 🔥</T> : null}
            </View>
            {showModel ? <T>Richtig: <T style={{ fontFamily: F.semibold }}>{cardLines(card!).correct}</T></T> : null}
            {result.note ? <T>{result.note}</T> : null}
            {card!.explain ? <T color={C.muted}>{card!.explain}</T> : null}
            <AnswerPics card={card!} />
          </Animated.View>
        ) : null}
      </ScrollView>
      <View style={styles.actions}>
        {result || !graded ? (
          <>
            <Pressable onPress={() => setFrag({ chip: result && !result.correct ? "warum" : undefined })} style={styles.small} hitSlop={6}>
              <T v="meta">{result && !result.correct ? "Warum?" : "? Frag"}</T>
              <T style={styles.en}>{result && !result.correct ? "why?" : "ask"}</T>
            </Pressable>
            <Button label="Weiter" en="next" onPress={advance} style={{ flex: 1 }} />
          </>
        ) : (
          <>
            <Pressable onPress={() => { setHaeCards(new Set(haeCards).add(card!.id)); setFrag({ chip: "hae" }); }}
              disabled={haeCards.has(card!.id)} style={[styles.small, haeCards.has(card!.id) && { opacity: 0.4 }]}>
              <T v="meta">Hä?</T>
              <T style={styles.en}>explain again</T>
            </Pressable>
            <Pressable onPress={advance} style={styles.small}><T v="meta">Später</T><T style={styles.en}>skip</T></Pressable>
            <View style={{ flex: 1 }} />
            <Pressable onPress={() => setFrag({})} style={styles.small}>
              <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                <Ionicons name="chatbubble-ellipses-outline" size={15} color={A.ask.fg} />
                <T v="meta" color={A.ask.fg}>Frag</T>
              </View>
              <T style={styles.en}>ask the tutor</T>
            </Pressable>
          </>
        )}
      </View>
      <FragSheet open={!!frag} cardId={card!.id} firstChip={frag?.chip} onClose={() => setFrag(null)} onCards={addCards} />
    </View>
  );
}

function Pill({ text, accent }: { text: string; accent?: boolean }) {
  return (
    <View style={{ paddingHorizontal: 12, paddingVertical: 5, borderRadius: R.pill, backgroundColor: accent ? C.accent : C.raised }}>
      <T style={{ fontFamily: F.semibold, fontSize: 14, color: accent ? C.onAccent : C.text }}>{text}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28 },
  head: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingTop: 6, minHeight: 48 },
  bar: { flexDirection: "row", gap: 4 },
  seg: { flex: 1, height: 4, borderRadius: 2 },
  feedback: { borderWidth: 1, borderRadius: R.md, padding: 14, gap: 6 },
  actions: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderColor: C.line },
  small: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: R.md, backgroundColor: C.raised, alignItems: "center" },
  en: { fontSize: 10, lineHeight: 12, color: C.faint },
});

/** After answering a recall card, the pictures of the concrete words in the right answer (never before: a picture on
 *  the question side gives the answer away and weakens what's remembered). */
function AnswerPics({ card }: { card: Served }) {
  if (!["gap", "type", "tiles"].includes(card.type)) return null;
  const pics = picsIn(cardLines(card).correct ?? "");
  if (!pics.length) return null;
  return (
    <View style={{ flexDirection: "row", gap: 12, flexWrap: "wrap", marginTop: 4 }}>
      {pics.map(({ word, pic }) => (
        <View key={word.de} style={{ alignItems: "center", gap: 4 }}>
          <WordPic pic={pic} size={52} label={word.en} />
          <T v="meta">{word.de}</T>
        </View>
      ))}
    </View>
  );
}
