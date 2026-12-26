// German text where every word can be tapped (the word popup: meaning, gender colour, plural) and the whole text can be
// held to see it in English (the translate sheet).
import { createContext, useContext } from "react";
import { Text, type TextStyle } from "react-native";
import { T, type Variant } from "../components/T";

/** Tapping a word: the word and the text it was in (so an unknown word can be explained in context). */
export const WordTap = createContext<(word: string, sentence: string) => void>(() => {});
/** Holding a text: show it in English. */
export const HoldTranslate = createContext<(text: string) => void>(() => {});

const TOKENS = /([A-Za-zÄÖÜäöüß]+(?:-[A-Za-zÄÖÜäöüß]+)*)/;

export function DeText({ children, v = "body", style, color }: { children: string; v?: Variant; style?: TextStyle; color?: string }) {
  const tap = useContext(WordTap);
  const hold = useContext(HoldTranslate);
  const parts = children.split(TOKENS);
  const translate = () => hold(children);
  return (
    <T v={v} style={style} color={color} onLongPress={translate}>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <Text key={i} onPress={() => tap(p, children)} onLongPress={translate} suppressHighlighting={false}>{p}</Text>
        ) : (
          p
        ),
      )}
    </T>
  );
}
