// Cards you answer: multiple choice, gap, word tiles, matching pairs, free typing.
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { T } from "../../components/T";
import { checkAnswer } from "../../lib/bundle";
import { changedWords } from "../../lib/diff";
import { normalise } from "../../lib/types";
import { C, F, G, R } from "../../theme";
import { DeText } from "../DeText";
import { AnswerInput, Choices, PlayButton, styles, type CardProps } from "./common";

const shuffle = <X,>(xs: X[]) => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

export function McqCard({ card, done, onAnswer }: CardProps<"mcq">) {
  return (
    <View style={{ gap: 18 }}>
      <DeText style={styles.q}>{card.q}</DeText>
      {card.audio ? <PlayButton audio={card.audio} /> : null}
      <Choices options={card.options} answer={card.answer} done={done} onAnswer={onAnswer} />
    </View>
  );
}

export function GapCard({ card, done, onAnswer }: CardProps<"gap">) {
  const [given, setGiven] = useState<string | null>(null);
  const [before, after] = card.text.split("___");
  const ok = given !== null && card.answer.some((a) => normalise(a) === normalise(given));
  const shown = done ? (ok ? given! : card.answer[0]) : "_____";
  return (
    <View style={{ gap: 18 }}>
      <T style={styles.q}>
        <DeText inline style={styles.q}>{before ?? ""}</DeText>
        <T style={[styles.q, { color: done ? (ok ? C.good : C.accent) : C.faint }]}>{shown}</T>
        <DeText inline style={styles.q}>{after ?? ""}</DeText>
      </T>
      {card.hint ? <T v="small">Tipp: {card.hint}</T> : null}
      <AnswerInput done={done} onSubmit={(s) => {
        setGiven(s);
        onAnswer(card.answer.some((a) => normalise(a) === normalise(s)), s);
      }} />
      {done && !ok && given ? <T v="small">Du: <T v="small" color={C.bad}>{given}</T></T> : null}
    </View>
  );
}

export function TilesCard({ card, done, onAnswer }: CardProps<"tiles">) {
  const pool = useMemo(() => shuffle(card.tiles.map((t, i) => ({ t, i }))), [card.tiles]);
  const [picked, setPicked] = useState<number[]>([]);
  const built = picked.map((i) => card.tiles[i]);
  const check = () => {
    const s = normalise(built.join(" "));
    onAnswer(card.answer.some((a) => normalise(a.join(" ")) === s), built.join(" "));
  };
  return (
    <View style={{ gap: 18 }}>
      <T style={styles.q}>{card.prompt}</T>
      <View style={{ minHeight: 56, borderBottomWidth: 1, borderColor: C.line, flexDirection: "row", flexWrap: "wrap", gap: 8, paddingBottom: 10 }}>
        {picked.map((i, k) => (
          <Pressable key={k} disabled={done} onPress={() => setPicked(picked.filter((_, j) => j !== k))} style={tile(true)}>
            <T style={{ fontSize: 17 }}>{card.tiles[i]}</T>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {pool.map(({ t, i }) => (
          <Pressable key={i} disabled={done || picked.includes(i)} onPress={() => setPicked([...picked, i])}
            style={[tile(false), picked.includes(i) && { opacity: 0.2 }]}>
            <T style={{ fontSize: 17 }}>{t}</T>
          </Pressable>
        ))}
      </View>
      {done ? <T v="small">Richtig: <T v="small" color={C.good}>{card.answer[0].join(" ")}</T></T> : (
        <Pressable onPress={check} disabled={picked.length < card.tiles.length}
          style={[styles.check, picked.length < card.tiles.length && { opacity: 0.4 }]}>
          <T style={{ fontFamily: F.bold, color: C.onAccent }}>Prüfen <T style={{ fontSize: 12, color: C.onAccent }}>· check</T></T>
        </Pressable>
      )}
    </View>
  );
}
const tile = (placed: boolean) => ({
  borderWidth: 1, borderColor: placed ? C.accent : C.line, backgroundColor: C.raised, borderRadius: R.sm, paddingHorizontal: 12, paddingVertical: 8,
});

export function MatchCard({ card, done, onAnswer }: CardProps<"match">) {
  const right = useMemo(() => shuffle(card.pairs.map((p, i) => ({ t: p[1], i }))), [card.pairs]);
  const [sel, setSel] = useState<number | null>(null);
  const [matched, setMatched] = useState<number[]>([]); // left items done
  const [used, setUsed] = useState<number[]>([]); // right tiles used (by position in `right`)
  const [wrong, setWrong] = useState<number | null>(null);
  const [misses, setMisses] = useState<string[]>([]); // "Rock → das"
  // any tile with the right text counts (two "der" tiles are the same answer: his report, 28 Dec)
  const pickRight = (k: number) => {
    if (sel === null || done) return;
    const [l, r] = card.pairs[sel];
    if (right[k].t === r) {
      const m = [...matched, sel];
      setMatched(m);
      setUsed([...used, k]);
      setSel(null);
      if (m.length === card.pairs.length) {
        const fixes = [...new Set(misses.map((x) => x.split(" → ")[0]))].map((w) => `${w} → ${card.pairs.find((p) => p[0] === w)?.[1]}`);
        onAnswer(misses.length === 0, misses.join(", ") || undefined,
          misses.length ? `All matched, with ${misses.length} wrong ${misses.length === 1 ? "tap" : "taps"} (${misses.join(", ")}). Right: ${fixes.join(", ")}.` : undefined);
      }
    } else {
      setMisses([...misses, `${l} → ${right[k].t}`]);
      setWrong(k);
      setTimeout(() => setWrong(null), 500);
    }
  };
  const colour = (t: string) => (t === "der" || t === "die" || t === "das" ? G[t] : C.text);
  return (
    <View style={{ gap: 18 }}>
      <T style={styles.q}>{card.prompt}</T>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <View style={{ flex: 1, gap: 10 }}>
          {card.pairs.map((p, i) => (
            <Pressable key={i} disabled={matched.includes(i) || done} onPress={() => setSel(i)}
              style={[styles.choice, sel === i && { borderColor: C.accent }, matched.includes(i) && { borderColor: C.good, backgroundColor: C.goodSoft }]}>
              <T>{p[0]}</T>
            </Pressable>
          ))}
        </View>
        <View style={{ flex: 1, gap: 10 }}>
          {right.map(({ t, i }, k) => (
            <Pressable key={i} disabled={used.includes(k) || done} onPress={() => pickRight(k)}
              style={[styles.choice, used.includes(k) && { borderColor: C.good, backgroundColor: C.goodSoft },
                wrong === k && { borderColor: C.bad, backgroundColor: C.badSoft }]}>
              <T color={colour(t)}>{t}</T>
            </Pressable>
          ))}
        </View>
      </View>
      {sel === null && !done && matched.length < card.pairs.length ? <T v="small">Tap a word on the left, then its partner.</T> : null}
    </View>
  );
}

export function TypeCard({ card, done, onAnswer }: CardProps<"type">) {
  const [busy, setBusy] = useState(false);
  const [given, setGiven] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [corrected, setCorrected] = useState<string | null>(null);
  const submit = async (s: string) => {
    setGiven(s);
    if (card.answer.some((a) => normalise(a) === normalise(s))) return onAnswer(true, s);
    setBusy(true);
    try {
      const prompt = card.questions?.length ? `${card.prompt}\n${card.questions.map((q, i) => `${i + 1}. ${q}`).join("\n")}` : card.prompt;
      const v = await checkAnswer({ prompt, answer: card.answer, given: s, scope: card.scope }); // the PC, or Claude directly
      const fixed = v.corrected && normalise(v.corrected) !== normalise(s) ? v.corrected : null;
      setCorrected(fixed);
      onAnswer(v.correct, s, v.feedback || undefined);
    } catch {
      setOffline(true); // neither the PC nor Claude: compare with the model answer yourself (the answer is queued)
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 18 }}>
      <T style={styles.q}>{card.prompt}</T>
      {card.questions?.length ? (
        <View style={{ gap: 8 }}>
          {card.questions.map((q, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 10 }}>
              <T v="heading" color={C.accent} style={{ width: 18 }}>{i + 1}</T>
              <DeText style={{ flex: 1 }}>{q}</DeText>
            </View>
          ))}
        </View>
      ) : null}
      <AnswerInput done={done || busy || offline} onSubmit={submit} placeholder="Auf Deutsch …" multiline tall={card.long} />
      {busy ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <ActivityIndicator size="small" color={C.accent} />
          <T v="small">Wird geprüft … (checking)</T>
        </View>
      ) : null}
      {corrected && given ? (
        <View style={{ padding: 12, borderRadius: R.md, backgroundColor: C.raised, gap: 4 }}>
          <T v="meta">Korrigiert</T>
          <T style={{ fontSize: 17, lineHeight: 25 }}>
            {changedWords(given, corrected).map((x, i) => (
              <T key={i} style={{ fontSize: 17, lineHeight: 25, fontFamily: x.changed ? F.bold : F.regular, color: x.changed ? C.accent : C.text }}>
                {x.w}{" "}
              </T>
            ))}
          </T>
        </View>
      ) : null}
      {offline && !done ? (
        <View style={{ gap: 10 }}>
          <T v="small">The tutor couldn&apos;t check this just now. Try again, or compare with this model answer and mark it yourself:</T>
          <DeText color={C.accent}>{card.answer[0]}</DeText>
          <Pressable style={[styles.choice, { alignItems: "center" }]} onPress={() => { setOffline(false); if (given) submit(given); }}>
            <T>Nochmal prüfen <T v="small">· check again</T></T>
          </Pressable>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Pressable style={[styles.choice, { flex: 1, alignItems: "center" }]} onPress={() => onAnswer(true, given ?? "")}>
              <T>Hatte ich ✓</T><T v="small">I got it right</T>
            </Pressable>
            <Pressable style={[styles.choice, { flex: 1, alignItems: "center" }]} onPress={() => onAnswer(false, given ?? "")}>
              <T>Nicht ganz</T><T v="small">not quite</T>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}
