// Cards you answer: multiple choice, gap, word tiles, matching pairs, free typing.
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { T } from "../../components/T";
import { api } from "../../lib/api";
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
        <DeText style={styles.q}>{before ?? ""}</DeText>
        <T style={[styles.q, { color: done ? (ok ? C.good : C.accent) : C.faint }]}>{shown}</T>
        <DeText style={styles.q}>{after ?? ""}</DeText>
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
          <T style={{ fontFamily: F.bold, color: C.onAccent }}>Prüfen</T>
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
  const [matched, setMatched] = useState<number[]>([]);
  const [wrong, setWrong] = useState<number | null>(null);
  const [misses, setMisses] = useState(0);
  const pickRight = (i: number) => {
    if (sel === null || done) return;
    if (i === sel) {
      const m = [...matched, i];
      setMatched(m);
      setSel(null);
      if (m.length === card.pairs.length) onAnswer(misses === 0, misses ? `${misses} wrong tries` : undefined);
    } else {
      setMisses(misses + 1);
      setWrong(i);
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
          {right.map(({ t, i }) => (
            <Pressable key={i} disabled={matched.includes(i) || done} onPress={() => pickRight(i)}
              style={[styles.choice, matched.includes(i) && { borderColor: C.good, backgroundColor: C.goodSoft },
                wrong === i && { borderColor: C.bad, backgroundColor: C.badSoft }]}>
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
  const submit = async (s: string) => {
    setGiven(s);
    if (card.answer.some((a) => normalise(a) === normalise(s))) return onAnswer(true, s);
    setBusy(true);
    try {
      const v = await api.check(card.prompt, card.answer, s, card.scope);
      onAnswer(v.correct, s, [v.feedback, v.corrected && normalise(v.corrected) !== normalise(s) ? `→ ${v.corrected}` : ""].filter(Boolean).join("\n"));
    } catch {
      setOffline(true); // no PC: compare with the model answer yourself
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 18 }}>
      <T style={styles.q}>{card.prompt}</T>
      <AnswerInput done={done || busy || offline} onSubmit={submit} placeholder="Auf Deutsch …" multiline />
      {busy ? <T v="small">Wird geprüft …</T> : null}
      {offline && !done ? (
        <View style={{ gap: 10 }}>
          <T v="small">Couldn&apos;t reach the PC to check. Model answer:</T>
          <DeText color={C.accent}>{card.answer[0]}</DeText>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Pressable style={[styles.choice, { flex: 1 }]} onPress={() => onAnswer(true, given ?? "")}><T>Hatte ich ✓</T></Pressable>
            <Pressable style={[styles.choice, { flex: 1 }]} onPress={() => onAnswer(false, given ?? "")}><T>Nicht ganz</T></Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}
