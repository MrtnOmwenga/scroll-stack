// The exercise cards the tutor drops into the chat, and the feedback cards that come back.
//   GroupCard     several short items (gaps, translations), answered together. No send button of its own (his feedback,
//                 27 Dec: he kept pressing the wrong one): the ➜ next to the message box sends the answers + the note.
//                 With fields still empty, ➜ (and Enter) go to the next empty one; ➜ again on an empty field sends anyway.
//   WritingCard   a writing task with direct questions; missing words go in <English> brackets (shown as yellow chips)
//   FeedbackCard  "3 von 5 richtig": each wrong line crossed out, the fixed line with the changes in bold, one line why
//   WordsCard     "Deine Wörter": the German for his <English> placeholders
import { useEffect, useRef, useState } from "react";
import { Pressable, TextInput, View, type TextInputInstance } from "react-native";
import { Picture } from "../components/Picture";
import { T } from "../components/T";
import { WordPic } from "../components/WordPic";
import { DeText } from "../learn/DeText";
import { changedWords } from "../lib/diff";
import type { Served } from "../lib/types";
import { picsIn } from "../lib/words";
import { A, C, F, R } from "../theme";
import { Label } from "./Bubbles";
import { placeholders } from "./flow";

const input = { borderWidth: 1.5, borderColor: C.line, backgroundColor: C.ink, borderRadius: R.md, paddingHorizontal: 12,
  paddingVertical: 9, color: C.text, fontFamily: F.regular, fontSize: 16 } as const;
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

export function GroupCard({ cards, label, done, onChange, onFocusInput, jump, onReady }: {
  cards: Served[]; label: string; done: boolean; onChange: (given: string[]) => void; onFocusInput: () => void;
  /** ➜ was pressed (a counter): go to the next empty field, or call onReady when there is none to go to */
  jump: number; onReady: () => void;
}) {
  const [v, setV] = useState<string[]>(() => cards.map(() => ""));
  const [focus, setFocus] = useState<number | null>(null);
  const refs = useRef<(TextInputInstance | null)[]>([]);
  const last = useRef<number | null>(null); // the field focused last (kept on blur: pressing ➜ may blur it)
  const jumped = useRef<number | null>(null); // the empty field ➜ moved to (➜ again there = send anyway)
  useEffect(() => {
    if (!jump || done) return;
    const empty = v.map((x, i) => (x.trim() ? -1 : i)).filter((i) => i >= 0);
    const at = last.current;
    if (!empty.length || (at !== null && jumped.current === at && !v[at].trim())) { onReady(); return; }
    const next = empty.find((i) => i > (at ?? -1)) ?? empty[0];
    jumped.current = next;
    refs.current[next]?.focus();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only when ➜ is pressed
  }, [jump]);
  return (
    <>
      <Label>{label}</Label>
      {cards[0].image ? <Picture path={cards[0].image} alt={cards[0].imageAlt} maxHeight={170} /> : null}
      {cards.map((c, i) => (
        <View key={c.id} style={{ gap: 6 }}>
          <ItemPrompt n={i + 1} card={c} />
          <TextInput
            ref={(r) => { refs.current[i] = r; }}
            value={v[i]}
            returnKeyType={i < cards.length - 1 ? "next" : "done"}
            submitBehavior={c.type === "type" ? "newline" : "submit"}
            onSubmitEditing={() => refs.current[i + 1]?.focus()}
            onChangeText={(s) => { const n = v.map((x, j) => (j === i ? s : x)); setV(n); onChange(n); }}
            editable={!done}
            placeholder="…"
            placeholderTextColor={C.faint}
            autoCapitalize={c.type === "type" ? "sentences" : "none"}
            autoCorrect={false}
            multiline={c.type === "type"}
            onFocus={() => { setFocus(i); last.current = i; onFocusInput(); }}
            onBlur={() => setFocus(null)}
            style={[input, focus === i && { borderColor: C.accent }, done && { opacity: 0.7 }]}
          />
        </View>
      ))}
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
        autoCorrect={false} style={[input, { minHeight: 130, textAlignVertical: "top", borderColor: done ? C.line : C.accent }, done && { opacity: 0.7 }]} />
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
    <T style={{ fontFamily: F.semibold, fontSize: 13, color: A.word.fg }}>{text}</T>
  </View>
);

/** One line of feedback. ok null = couldn't be checked (no PC, no Claude): he marks it himself against the model answer. */
export type Row = { n: number; ok: boolean | null; mine: string; right: string; why?: string };

/** The fixed line with the words that changed in bold (like the laptop corrections). */
export function Fixed({ mine, right, size = 16 }: { mine: string; right: string; size?: number }) {
  return (
    <T style={{ fontSize: size, lineHeight: size * 1.45 }}>
      {changedWords(mine, right).map((x, i) => (
        <T key={i} style={{ fontSize: size, lineHeight: size * 1.45, fontFamily: x.changed ? F.bold : F.regular, color: x.changed ? C.accent : C.text }}>
          {x.w}{" "}
        </T>
      ))}
    </T>
  );
}

/** His answer, with only the words the correction removed or changed struck through in red (the rest stays plain:
 *  "most times the entire sentence isn't wrong", 28 Dec). */
export function Mine({ mine, right, n }: { mine: string; right: string; n?: number }) {
  return (
    <T v="small" color={C.muted}>
      {n !== undefined ? `${n}  ` : ""}
      {changedWords(right, mine).map((x, i) => (
        <T key={i} v="small" color={x.changed ? C.bad + "DD" : C.muted} style={x.changed ? { textDecorationLine: "line-through" } : undefined}>{x.w}{" "}</T>
      ))}
    </T>
  );
}

export function FeedbackCard({ title, rows, onMark }: { title: string; rows: Row[]; onMark?: (n: number, ok: boolean) => void }) {
  const right = rows.filter((r) => r.ok === true).map((r) => r.n);
  const pics = rows.filter((r) => r.ok !== null).flatMap((r) => picsIn(r.right, 2)).slice(0, 4);
  return (
    <>
      <Label color={rows.every((r) => r.ok === false) ? C.bad : undefined}>{title}</Label>
      {rows.filter((r) => r.ok !== true).map((r) => (
        <View key={r.n} style={{ gap: 3, borderTopWidth: 1, borderColor: C.line, paddingTop: 8 }}>
          <View style={{ gap: 3, borderLeftWidth: r.ok === false ? 3 : 0, borderLeftColor: C.bad + "99", paddingLeft: r.ok === false ? 10 : 0 }}>
          {r.ok === false ? (
            <>
              {r.mine ? <Mine n={r.n} mine={r.mine} right={r.right} /> : <T v="small" color={C.bad + "CC"}>{r.n}  (leer · empty)</T>}
              <Fixed mine={r.mine} right={r.right} />
              {r.why ? <T v="small" color={C.muted}>{r.why}</T> : null}
            </>
          ) : (
            <>
              <T v="small" color={C.muted}>{r.n}  {r.mine}</T>
              <T v="small">Couldn&apos;t check this one (no connection). Model answer:</T>
              <DeText color={C.accent}>{r.right}</DeText>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <MarkButton label="Hatte ich ✓" en="I got it" onPress={() => onMark?.(r.n, true)} />
                <MarkButton label="Nicht ganz" en="not quite" onPress={() => onMark?.(r.n, false)} />
              </View>
            </>
          )}
          </View>
        </View>
      ))}
      {right.length ? (
        <T style={{ fontFamily: F.semibold, color: C.good, borderTopWidth: rows.length > right.length ? 1 : 0, borderColor: C.line,
          paddingTop: rows.length > right.length ? 8 : 0 }}>
          {right.length === rows.length ? "Alles richtig ✓" : `${right.join(", ")}: richtig ✓`}
        </T>
      ) : null}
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

const MarkButton = ({ label, en, onPress }: { label: string; en: string; onPress: () => void }) => (
  <Pressable onPress={onPress} style={{ flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: R.md, backgroundColor: C.raised }}>
    <T v="small" color={C.text}>{label}</T>
    <T style={{ fontSize: 10, lineHeight: 12, color: C.faint }}>{en}</T>
  </Pressable>
);

export function WordsCard({ words, added }: { words: { en: string; de: string; note?: string }[]; added: boolean }) {
  return (
    <>
      <Label>DEINE WÖRTER · YOUR WORDS</Label>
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
