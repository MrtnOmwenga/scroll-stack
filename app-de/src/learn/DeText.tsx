// German text: tap a word for its meaning (the word popup), select text to translate it or ask about it.
//
// Block text (the default) is a read-only TextInput, so Android's own selection works (his wish, 26 Dec): hold a word,
// drag the two handles, the system copy menu appears, and our SelectionBar appears with Übersetzen / Satz / Alles.
// A tap puts the (hidden) cursor on a word, which opens that word's popup. No keyboard (showSoftInputOnFocus off), and
// any edit (paste, cut) is undone at once.
//
// Inline text (`inline`, inside another line of text, e.g. the gap sentence or an answer option) can't be a TextInput:
// there a hold selects the word in JS and tapping more words stretches the selection.
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Text, TextInput, type TextInputInstance, type TextInputSelectionChangeEvent, type TextStyle } from "react-native";
import { T, VARIANTS, type Variant } from "../components/T";
import { A, C } from "../theme";

/** Tapping a word: the word and the text it was in (so an unknown word can be explained in context). */
export const WordTap = createContext<(word: string, sentence: string) => void>(() => {});

/** The current selection: which text (id), the whole text, and the selected characters [start, end). */
export type Selection = { id: string; full: string; start: number; end: number };
export const SelectionCtx = createContext<{ sel: Selection | null; setSel: (s: Selection | null) => void }>({ sel: null, setSel: () => {} });

const WORD = /[A-Za-zÄÖÜäöüß0-9]+(?:-[A-Za-zÄÖÜäöüß]+)*/g;
const TOKENS = /([A-Za-zÄÖÜäöüß0-9]+(?:-[A-Za-zÄÖÜäöüß]+)*)/;

export const selectedText = (s: Selection) => s.full.slice(s.start, s.end).trim();

/** Stretch a selection to the whole sentence around it (from after the previous . ! ? or line break to the next one). */
export function toSentence(s: Selection): Selection {
  let a = s.start;
  while (a > 0 && !/[.!?\n]/.test(s.full[a - 1])) a--;
  while (a < s.full.length && /\s/.test(s.full[a])) a++;
  let b = Math.max(s.end, a);
  while (b < s.full.length && !/[.!?\n]/.test(s.full[b])) b++;
  if (b < s.full.length && /[.!?]/.test(s.full[b])) b++;
  while (b < s.full.length && /[“"»)]/.test(s.full[b])) b++;
  return { ...s, start: a, end: b };
}

/** The word around a character position, or null on a space or punctuation. */
function wordAt(text: string, pos: number) {
  for (const m of text.matchAll(WORD)) if (pos >= m.index && pos <= m.index + m[0].length) return m[0];
  return null;
}

/** `holdOnly` (inline): words can be held (selected → SelectionBar) but a tap does nothing, for English text around
 *  German (the tutor's messages: his report, 27 Dec, that only the highlighted words could be held). */
export function DeText(p: { children: string; v?: Variant; style?: TextStyle; color?: string; inline?: boolean; holdOnly?: boolean }) {
  return p.inline ? <InlineText {...p} /> : <BlockText {...p} />;
}

function BlockText({ children, v = "body", style, color }: { children: string; v?: Variant; style?: TextStyle; color?: string }) {
  const tap = useContext(WordTap);
  const { sel, setSel } = useContext(SelectionCtx);
  const id = useRef(`t${Math.random().toString(36).slice(2)}`).current;
  const input = useRef<TextInputInstance>(null);
  const [nonce, setNonce] = useState(0); // remount to undo an edit
  const last = useRef({ start: 0, end: 0 });
  const touched = useRef(0);
  const mine = sel?.id === id ? sel : null;

  // the selection bar was closed: let go of the native selection too
  useEffect(() => { if (!mine) input.current?.blur(); }, [mine]);

  const onSel = (e: TextInputSelectionChangeEvent) => {
    const { start, end } = e.nativeEvent.selection;
    const prev = last.current;
    last.current = { start, end };
    if (start !== end) {
      if (!mine || mine.start !== start || mine.end !== end) setSel({ id, full: children, start, end });
      return;
    }
    // a collapsed selection right after a touch is a tap: open the word, unless it just cleared a selection
    if (Date.now() - touched.current > 800) return;
    if (prev.start !== prev.end || mine) { setSel(null); return; }
    const w = wordAt(children, start);
    if (w) { input.current?.blur(); tap(w, children); }
  };

  return (
    <TextInput
      key={nonce}
      ref={input}
      value={children}
      multiline
      scrollEnabled={false}
      showSoftInputOnFocus={false}
      caretHidden
      autoCorrect={false}
      spellCheck={false}
      underlineColorAndroid="transparent"
      selectionColor={A.word.fg + "66"}
      selectionHandleColor={A.word.fg}
      selection={mine ? { start: mine.start, end: mine.end } : undefined}
      onTouchStart={() => { touched.current = Date.now(); }}
      onSelectionChange={onSel}
      onChangeText={(t) => { if (t !== children) setNonce(nonce + 1); }}
      style={[VARIANTS[v], { color: color ?? (VARIANTS[v].color as string) ?? C.text, padding: 0, margin: 0, includeFontPadding: false,
        textAlignVertical: "top" }, style]}
    />
  );
}

function InlineText({ children, v = "body", style, color, holdOnly }: { children: string; v?: Variant; style?: TextStyle; color?: string; holdOnly?: boolean }) {
  const tap = useContext(WordTap);
  const { sel, setSel } = useContext(SelectionCtx);
  const id = useRef(`t${Math.random().toString(36).slice(2)}`).current;
  const parts = children.split(TOKENS);
  const offsets = parts.reduce<number[]>((o, _, i) => [...o, i ? o[i - 1] + parts[i - 1].length : 0], []);
  const mine = sel?.id === id ? sel : null;
  const range = (i: number) => ({ start: offsets[i], end: offsets[i] + parts[i].length });
  const press = (i: number) => {
    if (mine) { const r = range(i); setSel({ ...mine, start: Math.min(mine.start, r.start), end: Math.max(mine.end, r.end) }); }
    else if (!holdOnly) tap(parts[i], children);
  };
  const on = (i: number) => !!mine && offsets[i] < mine.end && offsets[i] + parts[i].length > mine.start;
  return (
    <T v={v} style={style} color={color}>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <Text key={i} onPress={() => press(i)} onLongPress={() => setSel({ id, full: children, ...range(i) })} suppressHighlighting
            style={on(i) ? { backgroundColor: A.word.bg, color: A.word.fg } : undefined}>{p}</Text>
        ) : on(i) ? <Text key={i} style={{ backgroundColor: A.word.bg }}>{p}</Text> : p,
      )}
    </T>
  );
}
