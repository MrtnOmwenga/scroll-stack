// The bar that appears while German text is selected (hold a word): the selected text, then Übersetzen (translate
// drawer), Frag (the same drawer, straight to the question box), Satz (stretch to the sentence), Alles (the whole text), Wort (the word
// popup, for one word) and × to clear. Tap more words of the same text to stretch the selection.
import { Ionicons } from "@expo/vector-icons";
import { useContext, useEffect, useState } from "react";
import { Keyboard, Pressable, View } from "react-native";
import { T } from "../components/T";
import { A, C, F, R } from "../theme";
import { SelectionCtx, selectedText, toSentence, WordTap } from "./DeText";

export function SelectionBar({ bottom, onTranslate }: { bottom: number; onTranslate: (text: string, ask?: boolean) => void }) {
  const { sel, setSel } = useContext(SelectionCtx);
  const tap = useContext(WordTap);
  // with the keyboard open (typing an answer), the bar sits just above it, not behind it (his feedback, 27 Dec)
  const [keyboard, setKeyboard] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (e) => setKeyboard(e.endCoordinates.height));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboard(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  if (!sel) return null;
  const text = selectedText(sel);
  const oneWord = /^[A-Za-zÄÖÜäöüß0-9-]+$/.test(text);
  const btn = (label: string, en: string, onPress: () => void, main?: boolean) => (
    <Pressable onPress={onPress} style={({ pressed }) => [{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: R.md, alignItems: "center",
      backgroundColor: main ? A.word.fg : C.raised }, pressed && { opacity: 0.75 }]}>
      <T style={{ fontFamily: F.bold, fontSize: 14, color: main ? C.ink : C.text }}>{label}</T>
      <T style={{ fontSize: 10, lineHeight: 12, color: main ? C.ink : C.faint }}>{en}</T>
    </Pressable>
  );
  return (
    <View style={{ position: "absolute", left: 10, right: 10, bottom: (keyboard || bottom) + 10, padding: 12, borderRadius: R.lg, backgroundColor: C.surface,
      borderWidth: 1, borderColor: A.word.fg, gap: 10, elevation: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
        <T numberOfLines={2} style={{ flex: 1, fontFamily: F.semibold, color: A.word.fg }}>„{text}“</T>
        <Pressable onPress={() => setSel(null)} hitSlop={10}><Ionicons name="close" size={22} color={C.muted} /></Pressable>
      </View>
      <T v="meta" color={C.faint}>Drag the handles (or tap more words) to change the selection</T>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {btn("Übersetzen", "translate", () => { setSel(null); Keyboard.dismiss(); onTranslate(text); }, true)}
        {btn("Frag", "ask about it", () => { setSel(null); Keyboard.dismiss(); onTranslate(text, true); })}
        {btn("Satz", "sentence", () => setSel(toSentence(sel)))}
        {btn("Alles", "all", () => setSel({ ...sel, start: 0, end: sel.full.length }))}
        {oneWord ? btn("Wort", "word info", () => { setSel(null); Keyboard.dismiss(); tap(text, sel.full); }) : null}
      </View>
    </View>
  );
}
