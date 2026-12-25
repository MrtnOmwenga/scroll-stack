// German text where every word can be tapped: the word popup shows it from the word list, with its gender colour.
import { createContext, useContext } from "react";
import { Text, type TextStyle } from "react-native";
import { T, type Variant } from "../components/T";

/** Tapping a word: the word and the text it was in (so an unknown word can be explained in context). */
export const WordTap = createContext<(word: string, sentence: string) => void>(() => {});

const TOKENS = /([A-Za-zÄÖÜäöüß]+(?:-[A-Za-zÄÖÜäöüß]+)*)/;

export function DeText({ children, v = "body", style, color }: { children: string; v?: Variant; style?: TextStyle; color?: string }) {
  const tap = useContext(WordTap);
  const parts = children.split(TOKENS);
  return (
    <T v={v} style={style} color={color}>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <Text key={i} onPress={() => tap(p, children)} suppressHighlighting={false}>{p}</Text>
        ) : (
          p
        ),
      )}
    </T>
  );
}
