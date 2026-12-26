// German text where every word can be tapped (the word popup: meaning, gender colour, plural) and held to select it.
// Selecting (his design, 26 Dec): hold a word → it's selected and a bar appears at the bottom (SelectionBar) with
// Übersetzen / Satz / Alles / Wort. While a selection is open, tapping another word of the same text stretches the
// selection to it. Plain JS (no system text selection, which would need native code for a custom menu item).
import { createContext, useContext, useRef } from "react";
import { Text, type TextStyle } from "react-native";
import { T, type Variant } from "../components/T";
import { A } from "../theme";

/** Tapping a word: the word and the text it was in (so an unknown word can be explained in context). */
export const WordTap = createContext<(word: string, sentence: string) => void>(() => {});

/** The current selection: which text (id), its parts, and the first and last selected part. */
export type Selection = { id: string; parts: string[]; start: number; end: number; full: string };
export const SelectionCtx = createContext<{ sel: Selection | null; setSel: (s: Selection | null) => void }>({ sel: null, setSel: () => {} });

const TOKENS = /([A-Za-zÄÖÜäöüß0-9]+(?:-[A-Za-zÄÖÜäöüß]+)*)/;

/** The selected text: from the first to the last selected word, with the spaces and punctuation between them. */
export const selectedText = (s: Selection) => s.parts.slice(s.start, s.end + 1).join("").trim();

/** Stretch a selection to the whole sentence around it (up to . ! ? or a line break). */
export function toSentence(s: Selection): Selection {
  const stop = (p: string) => /[.!?\n]/.test(p);
  let a = s.start;
  while (a > 0 && !stop(s.parts[a - 1])) a--;
  let b = s.end;
  while (b < s.parts.length - 1 && !stop(s.parts[b])) b++;
  // b may now be a separator holding the full stop: keep the stop, drop what follows it
  const parts = [...s.parts];
  if (b % 2 === 0) parts[b] = parts[b].replace(/([.!?]).*$/s, "$1");
  return { ...s, parts, start: a, end: b };
}

export function DeText({ children, v = "body", style, color }: { children: string; v?: Variant; style?: TextStyle; color?: string }) {
  const tap = useContext(WordTap);
  const { sel, setSel } = useContext(SelectionCtx);
  const id = useRef(`t${Math.random().toString(36).slice(2)}`).current;
  const parts = children.split(TOKENS);
  const mine = sel?.id === id ? sel : null;
  const select = (i: number) => setSel({ id, parts, start: i, end: i, full: children });
  const press = (i: number) => {
    if (mine) setSel({ ...mine, start: Math.min(mine.start, i), end: Math.max(mine.end, i) });
    else tap(parts[i], children);
  };
  const on = (i: number) => !!mine && i >= mine.start && i <= mine.end;
  return (
    <T v={v} style={style} color={color}>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <Text key={i} onPress={() => press(i)} onLongPress={() => select(i)} suppressHighlighting
            style={on(i) ? { backgroundColor: A.word.bg, color: A.word.fg } : undefined}>{p}</Text>
        ) : on(i) ? <Text key={i} style={{ backgroundColor: A.word.bg }}>{p}</Text> : p,
      )}
    </T>
  );
}
