// The exercise cards the tutor drops into the chat.
//   GroupCard     several short items (gaps, translations), answered together and sent with the button next to the box
//                 ("Prüfen 3/5"). With fields still empty, the button goes to the next empty one first.
//                 Redesign (29 Dec, design review):
//                 - retry before reveal: a wrong item first gets a nudge (his wrong words underlined, a hint without the
//                   answer) and one more try; only then the correction (Lyster & Ranta: learners fix far more when asked
//                   to try again than when handed the answer). Items right the first time are locked with a ✓.
//                 - the card turns into its result in place (no second card, his answers not shown twice); the right
//                   word slides up under his crossed-out one; finished cards fold to one line (tap to open).
//                 - red only on the wrong words, never on the whole card; ✓/✗ icons, not colour alone.
//   WritingCard   a writing task with direct questions; missing words go in <English> brackets (shown as yellow chips)
//   FixedCard     a corrected writing task: his words that changed crossed out, the fixed text with the changes in bold
//   WordsCard     "Deine Wörter": the German for his <English> placeholders
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import { TextInput, View, type TextInputInstance } from "react-native";
import Animated, { FadeIn, FadeInDown, LinearTransition } from "react-native-reanimated";
import { Picture } from "../components/Picture";
import { T } from "../components/T";
import { Tap } from "../components/Tap";
import { WordPic } from "../components/WordPic";
import { DeText } from "../learn/DeText";
import { changedWords, fixCount } from "../lib/diff";
import { en } from "../lib/prefs";
import type { Served } from "../lib/types";
import { picsIn } from "../lib/words";
import { A, C, F, R, S } from "../theme";
import { Label } from "./Bubbles";
import { placeholders } from "./flow";

const input = { borderWidth: 1.5, borderColor: C.edge, backgroundColor: C.ink, borderRadius: R.md, paddingHorizontal: 12,
  paddingVertical: 10, color: C.text, fontFamily: F.regular, fontSize: S.body, minHeight: 48 } as const;

/** One line of feedback. ok null = couldn't be checked (no PC, no Claude): he marks it himself against the model answer.
 *  `second`: right on the second try (after a nudge). */
export type Row = { n: number; ok: boolean | null; mine: string; right: string; why?: string; second?: boolean };
/** A nudge for an item that was wrong the first time: which of his words are off, and a hint without the answer. */
export type Retry = { wrong: string[]; hint?: string };

/** One item's question: a gap sentence (German, tappable) or a prompt (usually English). */
function ItemPrompt({ n, card }: { n: number; card: Served }) {
  const num = <T style={{ fontFamily: F.bold, color: C.muted }}>{n}  </T>;
  if (card.type === "gap") {
    const [before, after] = card.text.split("___");
    return (
      <T>
        {num}
        <DeText inline>{before ?? ""}</DeText>
        <T color={C.faint}>_____</T>
        <DeText inline>{after ?? ""}</DeText>
        {card.hint ? <T v="small"> ({card.hint})</T> : null}
      </T>
    );
  }
  return <T>{num}{card.type === "type" ? card.prompt : ""}</T>;
}

/** Status icon: ✓ right, ✗ wrong, ↻ right on the second try. Colour plus shape, never colour alone. */
export function Mark({ ok, second, size = 20 }: { ok: boolean | null; second?: boolean; size?: number }) {
  const col = ok === null ? C.muted : !ok ? C.bad : second ? C.warn : C.good;
  const name = ok === null ? "help" : !ok ? "close" : second ? "refresh" : "checkmark";
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: col + "26", alignItems: "center", justifyContent: "center", marginTop: 2 }}>
      <Ionicons name={name} size={size * 0.65} color={col} />
    </View>
  );
}

const bare = (w: string) => w.toLowerCase().replace(/[.,!?;:"'„“]/g, "");

/** His answer with the wrong words underlined (the nudge: where, not what). */
function Underlined({ text, wrong }: { text: string; wrong: string[] }) {
  const bad = new Set(wrong.map(bare));
  return (
    <T v="small" color={C.muted}>
      {text.split(/\s+/).filter(Boolean).map((w, i) => {
        const hit = bad.has(bare(w));
        return <T key={i} v="small" color={hit ? C.bad : C.muted} style={hit ? { textDecorationLine: "underline", fontFamily: F.semibold } : undefined}>{w}{" "}</T>;
      })}
    </T>
  );
}

export function GroupCard({ cards, label, done, rows, title, retry, collapsed, onToggle, onMark, onChange, onFocusInput, jump, onReady }: {
  cards: Served[]; label: string; done: boolean;
  /** the result (the card has turned into its feedback) */
  rows?: Row[]; title?: string;
  /** items waiting for their second try (by index) */
  retry?: Record<number, Retry>;
  collapsed?: boolean; onToggle?: () => void;
  onMark?: (n: number, ok: boolean) => void;
  onChange: (given: string[]) => void; onFocusInput: () => void;
  /** the button was pressed (a counter): go to the next empty field, or call onReady when there is none to go to */
  jump: number; onReady: () => void;
}) {
  const [v, setV] = useState<string[]>(() => cards.map(() => ""));
  const [focus, setFocus] = useState<number | null>(null);
  const refs = useRef<(TextInputInstance | null)[]>([]);
  const last = useRef<number | null>(null); // the field focused last (kept on blur: pressing the button may blur it)
  const jumped = useRef<number | null>(null); // the empty field the button moved to (pressed again there = send anyway)
  const locked = (i: number) => !!retry && !(i in retry); // right the first time: stays as it is during the retry
  useEffect(() => {
    if (!jump || done) return;
    const empty = v.map((x, i) => (x.trim() || locked(i) ? -1 : i)).filter((i) => i >= 0);
    const at = last.current;
    if (!empty.length || (at !== null && jumped.current === at && !v[at].trim())) { onReady(); return; }
    const next = empty.find((i) => i > (at ?? -1)) ?? empty[0];
    jumped.current = next;
    refs.current[next]?.focus();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the button is pressed
  }, [jump]);
  // a retry: the first item to fix gets the focus
  useEffect(() => {
    if (!retry) return;
    const first = Object.keys(retry).map(Number).sort((a, b) => a - b)[0];
    if (first !== undefined) setTimeout(() => refs.current[first]?.focus(), 250);
  }, [retry]);

  if (rows) {
    const right = rows.filter((r) => r.ok).length;
    if (collapsed) {
      return (
        <Tap onPress={onToggle} quiet label={`${right} von ${rows.length} richtig. Öffnen`} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 32 }}>
          <Mark ok={right > 0} second={right > 0 && right < rows.length} />
          <T v="ui" style={{ flex: 1 }} numberOfLines={1}>{right} von {rows.length} richtig <T v="small">· {label}</T></T>
          <Ionicons name="chevron-down" size={18} color={C.muted} />
        </Tap>
      );
    }
    return <Result label={label} title={title} rows={rows} onMark={onMark} onToggle={onToggle} />;
  }

  const nRetry = retry ? Object.keys(retry).length : 0;
  return (
    <>
      <Label>{label}</Label>
      {cards[0].image ? <Picture path={cards[0].image} alt={cards[0].imageAlt} maxHeight={170} /> : null}
      {retry ? <T v="small" color={C.text}>Nicht ganz: {nRetry === 1 ? "one needs" : `${nRetry} need`} another look. Try once more.</T> : null}
      {cards.map((c, i) => {
        const r = retry?.[i];
        const lock = locked(i);
        return (
          <Animated.View key={c.id} layout={LinearTransition.duration(220)} style={{ gap: 6 }}>
            <ItemPrompt n={i + 1} card={c} />
            {r ? (
              <Animated.View entering={FadeIn.duration(220)} style={{ gap: 2 }}>
                {r.wrong.length ? <Underlined text={v[i]} wrong={r.wrong} /> : null}
                {r.hint ? <T v="small" color={C.text}>Tipp: {r.hint}</T> : null}
              </Animated.View>
            ) : null}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <TextInput
                ref={(x) => { refs.current[i] = x; }}
                value={v[i]}
                returnKeyType={i < cards.length - 1 ? "next" : "done"}
                submitBehavior={c.type === "type" ? "newline" : "submit"}
                onSubmitEditing={() => refs.current[i + 1]?.focus()}
                onChangeText={(s) => { const n = v.map((x, j) => (j === i ? s : x)); setV(n); onChange(n); }}
                editable={!done && !lock}
                placeholder="…"
                placeholderTextColor={C.faint}
                autoCapitalize={c.type === "type" ? "sentences" : "none"}
                autoCorrect={false}
                multiline={c.type === "type"}
                onFocus={() => { setFocus(i); last.current = i; onFocusInput(); }}
                onBlur={() => setFocus(null)}
                style={[input, { flex: 1 }, focus === i && { borderColor: C.accent }, r && focus !== i && { borderColor: C.bad + "AA" },
                  lock && { borderColor: C.good + "66", opacity: 0.75 }, done && { opacity: 0.7 }]}
              />
              {lock ? <Mark ok /> : null}
            </View>
          </Animated.View>
        );
      })}
    </>
  );
}

/** The finished exercise: every item with its mark; wrong ones show his answer (wrong words crossed out) and the fix,
 *  which slides up into place. */
function Result({ label, title, rows, onMark, onToggle }: { label: string; title?: string; rows: Row[]; onMark?: (n: number, ok: boolean) => void; onToggle?: () => void }) {
  const pics = rows.filter((r) => r.ok !== null).flatMap((r) => picsIn(r.right, 2)).slice(0, 4);
  return (
    <>
      <Tap onPress={onToggle} disabled={!onToggle} quiet style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Label>{label}</Label>
          {title ? <T v="heading">{title}</T> : null}
        </View>
        {onToggle ? <Ionicons name="chevron-up" size={18} color={C.muted} /> : null}
      </Tap>
      {rows.map((r) => (
        <View key={r.n} style={{ flexDirection: "row", gap: 10, borderTopWidth: 1, borderColor: C.line, paddingTop: 8 }}>
          <Mark ok={r.ok} second={r.second} />
          <View style={{ flex: 1, gap: 3 }}>
            {r.ok === true ? (
              <>
                <DeText>{r.right}</DeText>
                {r.second ? <T v="small" color={C.warn}>Right on the second try</T> : null}
              </>
            ) : r.ok === false ? (
              <>
                {r.mine ? <Mine mine={r.mine} right={r.right} /> : <T v="small" color={C.muted}>(leer{en(" · empty") ?? ""})</T>}
                <Animated.View entering={FadeInDown.delay(260).duration(280)}>
                  <Fixed mine={r.mine} right={r.right} />
                </Animated.View>
                {r.why ? <T v="small" color={C.muted}>{r.why}</T> : null}
              </>
            ) : (
              <>
                <T v="small" color={C.muted}>{r.mine}</T>
                <T v="small">Couldn&apos;t check this one (no connection). Model answer:</T>
                <DeText color={C.accent}>{r.right}</DeText>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <MarkButton label="Hatte ich" hint="I got it" onPress={() => onMark?.(r.n, true)} />
                  <MarkButton label="Nicht ganz" hint="not quite" onPress={() => onMark?.(r.n, false)} />
                </View>
              </>
            )}
          </View>
        </View>
      ))}
      {pics.length ? (
        <View style={{ flexDirection: "row", gap: 12, flexWrap: "wrap" }}>
          {pics.map(({ word, pic }) => (
            <View key={word.de} style={{ alignItems: "center", gap: 2 }}>
              <WordPic pic={pic} size={44} label={word.en} />
              <T v="meta">{word.de}</T>
            </View>
          ))}
        </View>
      ) : null}
    </>
  );
}

/** A writing task. `start` = the text to begin with (the rewrite starts from his own text). */
export function WritingCard({ card, label, start, done, onChange, onFocusInput }: {
  card: Extract<Served, { type: "type" }>; label: string; start?: string; done: boolean; onChange: (text: string) => void; onFocusInput: () => void;
}) {
  const [v, setV] = useState(start ?? "");
  const ph = placeholders(v);
  return (
    <>
      <Label>{label}</Label>
      {card.image ? <Picture path={card.image} alt={card.imageAlt} maxHeight={170} /> : null}
      {start === undefined ? <T>{card.prompt}</T> : null}
      {start === undefined && card.questions?.length ? (
        <View style={{ gap: 6 }}>
          {card.questions.map((q, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 8 }}>
              <T style={{ fontFamily: F.bold, color: C.muted, width: 16 }}>{i + 1}</T>
              <DeText style={{ flex: 1 }}>{q}</DeText>
            </View>
          ))}
        </View>
      ) : null}
      {start === undefined ? (
        <T v="small">Missing a word? Write it in English in {"<angle brackets>"}, and I&apos;ll give you the German.</T>
      ) : null}
      <TextInput value={v} onChangeText={(s) => { setV(s); onChange(s); }} onFocus={onFocusInput} editable={!done} multiline placeholder="Auf Deutsch …" placeholderTextColor={C.faint}
        autoCorrect={false} style={[input, { minHeight: 130, textAlignVertical: "top", borderColor: done ? C.edge : C.accent }, done && { opacity: 0.7 }]} />
      {ph.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          <T v="meta">{ph.length} {ph.length === 1 ? "placeholder" : "placeholders"}:</T>
          {ph.map((p, i) => <Chip key={i} text={p} />)}
        </View>
      ) : null}
    </>
  );
}

const Chip = ({ text }: { text: string }) => (
  <View style={{ backgroundColor: A.word.bg, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 }}>
    <T style={{ fontFamily: F.semibold, fontSize: S.sm, lineHeight: 19, color: A.word.fg }}>{text}</T>
  </View>
);

/** The fixed line with the words that changed in bold (like the laptop corrections). */
export function Fixed({ mine, right, size = S.body }: { mine: string; right: string; size?: number }) {
  return (
    <T style={{ fontSize: size, lineHeight: Math.round(size * 1.4) }}>
      {changedWords(mine, right).map((x, i) => (
        <T key={i} style={{ fontSize: size, lineHeight: Math.round(size * 1.4), fontFamily: x.changed ? F.bold : F.regular, color: x.changed ? C.accent : C.text }}>
          {x.w}{" "}
        </T>
      ))}
    </T>
  );
}

/** His answer, with only the words the correction removed or changed struck through in red (the rest stays plain). */
export function Mine({ mine, right, n }: { mine: string; right: string; n?: number }) {
  return (
    <T v="small" color={C.muted}>
      {n !== undefined ? `${n}  ` : ""}
      {changedWords(right, mine).map((x, i) => (
        <T key={i} v="small" color={x.changed ? C.bad : C.muted} style={x.changed ? { textDecorationLine: "line-through" } : undefined}>{x.w}{" "}</T>
      ))}
    </T>
  );
}

/** His words that the correction changed (for the nudge before a retry). */
export const wrongWords = (mine: string, right: string) => changedWords(right, mine).filter((x) => x.changed).map((x) => x.w);

/** A corrected writing task: right (✓), almost (↻ amber, 1–2 slips) or corrected (✗ with the number of fixes). */
export function FixedCard({ mine, right, feedback, correct }: { mine: string; right: string; feedback?: string; correct: boolean }) {
  const n = fixCount(mine, right);
  const head = n === 0 ? "Richtig" : correct ? `Fast richtig · ${n} ${n === 1 ? "Korrektur" : "Korrekturen"}` : `${n} Korrekturen`;
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Mark ok={n === 0 || correct} second={n > 0 && correct} />
        <T v="heading">{head}</T>
      </View>
      {mine !== right ? <Mine mine={mine} right={right} /> : null}
      <Animated.View entering={FadeInDown.delay(260).duration(280)}>
        {n === 0 ? <DeText>{mine}</DeText> : <Fixed mine={mine} right={right} />}
      </Animated.View>
      {feedback ? <T v="small" color={C.muted}>{feedback}</T> : null}
    </>
  );
}

const MarkButton = ({ label, hint, onPress }: { label: string; hint: string; onPress: () => void }) => (
  <Tap onPress={onPress} style={{ flex: 1, alignItems: "center", justifyContent: "center", minHeight: 48, paddingVertical: 6, borderRadius: R.md, backgroundColor: C.raised }}>
    <T v="small" color={C.text}>{label}</T>
    {en(hint) ? <T v="meta">{hint}</T> : null}
  </Tap>
);

export function WordsCard({ words, added }: { words: { en: string; de: string; note?: string }[]; added: boolean }) {
  return (
    <>
      <Label>Deine Wörter{en(" · your words") ?? ""}</Label>
      {words.map((w, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start", borderTopWidth: 1, borderColor: C.line, paddingTop: 8 }}>
          <Chip text={w.en} />
          <View style={{ flex: 1 }}>
            <DeText style={{ fontFamily: F.bold }} color={C.accent}>{w.de}</DeText>
            {w.note ? <T v="small" color={C.muted}>{w.note}</T> : null}
          </View>
        </View>
      ))}
      {added ? <T v="small" color={A.review.fg} style={{ fontFamily: F.semibold }}>+ {words.length} {words.length === 1 ? "Wort kommt" : "Wörter kommen"} in deine Wiederholungen</T> : null}
    </>
  );
}
