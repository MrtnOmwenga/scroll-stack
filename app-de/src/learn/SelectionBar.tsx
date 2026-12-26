// The bar that appears while German text is selected (hold a word): the selected text, then Übersetzen (translate
// drawer, where you can also ask about it), Satz (stretch to the sentence), Alles (the whole text), Wort (the word
// popup, for one word) and × to clear. Tap more words of the same text to stretch the selection.
import { Ionicons } from "@expo/vector-icons";
import { useContext } from "react";
import { Pressable, View } from "react-native";
import { T } from "../components/T";
import { A, C, F, R } from "../theme";
import { SelectionCtx, selectedText, toSentence, WordTap } from "./DeText";

export function SelectionBar({ bottom, onTranslate }: { bottom: number; onTranslate: (text: string) => void }) {
  const { sel, setSel } = useContext(SelectionCtx);
  const tap = useContext(WordTap);
  if (!sel) return null;
  const text = selectedText(sel);
  const oneWord = sel.start === sel.end;
  const btn = (label: string, en: string, onPress: () => void, main?: boolean) => (
    <Pressable onPress={onPress} style={({ pressed }) => [{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: R.md, alignItems: "center",
      backgroundColor: main ? A.word.fg : C.raised }, pressed && { opacity: 0.75 }]}>
      <T style={{ fontFamily: F.bold, fontSize: 14, color: main ? C.ink : C.text }}>{label}</T>
      <T style={{ fontSize: 10, lineHeight: 12, color: main ? C.ink : C.faint }}>{en}</T>
    </Pressable>
  );
  return (
    <View style={{ position: "absolute", left: 10, right: 10, bottom: bottom + 10, padding: 12, borderRadius: R.lg, backgroundColor: C.surface,
      borderWidth: 1, borderColor: A.word.fg, gap: 10, elevation: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
        <T numberOfLines={2} style={{ flex: 1, fontFamily: F.semibold, color: A.word.fg }}>„{text}“</T>
        <Pressable onPress={() => setSel(null)} hitSlop={10}><Ionicons name="close" size={22} color={C.muted} /></Pressable>
      </View>
      <T v="meta" color={C.faint}>Tap more words to stretch the selection</T>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {btn("Übersetzen", "translate", () => { setSel(null); onTranslate(text); }, true)}
        {btn("Satz", "sentence", () => setSel(toSentence(sel)))}
        {btn("Alles", "all", () => setSel({ ...sel, parts: sel.full.split(/([A-Za-zÄÖÜäöüß0-9]+(?:-[A-Za-zÄÖÜäöüß]+)*)/), start: 0,
          end: sel.full.split(/([A-Za-zÄÖÜäöüß0-9]+(?:-[A-Za-zÄÖÜäöüß]+)*)/).length - 1 }))}
        {oneWord ? btn("Wort", "word info", () => { setSel(null); tap(text, sel.full); }) : null}
      </View>
    </View>
  );
}
