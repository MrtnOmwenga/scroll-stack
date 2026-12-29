// The bar that appears while German text is selected (hold a word). Redesigned 27 Dec (his feedback: "just multiple
// buttons in a row"): it answers the question you held the word for straight away.
//   „die Fotos zeigen“                       ✕
//   show the photos                    mehr ›     ← the meaning, at once (word list for one word, else translated)
//   [ Wort | Satz | Alles ]          [💬 Frag]    ← how much is selected · ask the tutor about it
// "mehr ›" opens the word popup (one word: gender, plural, audio) or the translate drawer (more text).
// It sits just above the keyboard when the keyboard is open.
import { Ionicons } from "@expo/vector-icons";
import { useContext, useEffect, useState } from "react";
import { Keyboard, Pressable, View } from "react-native";
import Animated, { FadeOut, SlideInDown, ZoomIn } from "react-native-reanimated";
import { Tap } from "../components/Tap";
import { T } from "../components/T";
import { api } from "../lib/api";
import { pcDown } from "../lib/net";
import { lookup } from "../lib/words";
import { A, C, F, R, S } from "../theme";
import { SelectionCtx, selectedText, toSentence, WordTap, type Selection } from "./DeText";

const WORD = /[A-Za-zÄÖÜäöüß0-9]+(?:-[A-Za-zÄÖÜäöüß]+)*/g;
const cache = new Map<string, string>();

/** The single word at the selection's start. */
function toWord(s: Selection): Selection {
  for (const m of s.full.matchAll(WORD)) if (s.start >= m.index && s.start <= m.index + m[0].length) return { ...s, start: m.index, end: m.index + m[0].length };
  return s;
}

export function SelectionBar({ bottom, onTranslate }: { bottom: number; onTranslate: (text: string, ask?: boolean) => void }) {
  const { sel, setSel } = useContext(SelectionCtx);
  const tap = useContext(WordTap);
  const [keyboard, setKeyboard] = useState(0);
  const [en, setEn] = useState<string | null>(null);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (e) => setKeyboard(e.endCoordinates.height));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboard(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  const text = sel ? selectedText(sel) : "";
  const oneWord = /^[A-Za-zÄÖÜäöüß0-9-]+$/.test(text);
  // the meaning: from the word list for one word (instant, offline), else the PC's translation (cached, a short wait)
  useEffect(() => {
    if (!text) return;
    const hit = oneWord ? lookup(text)[0] : undefined;
    if (hit) { setEn(`${hit.de} · ${hit.en}`); return; }
    if (cache.has(text)) { setEn(cache.get(text)!); return; }
    if (pcDown()) { setEn(oneWord ? "not in your word list · tap mehr" : "no translation while the PC is off"); return; }
    setEn(null);
    let gone = false;
    const t = setTimeout(() => {
      api.translate(text).then((r) => { cache.set(text, r.en); if (!gone) setEn(r.en); })
        .catch(() => { if (!gone) setEn(oneWord ? "not in your word list · tap mehr" : "no translation right now (PC off)"); });
    }, 350); // stretching the selection: wait until it settles
    return () => { gone = true; clearTimeout(t); };
  }, [text, oneWord]);

  if (!sel) return null;
  const close = () => setSel(null);
  const scopes: { label: string; to: Selection }[] = [
    { label: "Wort", to: toWord(sel) },
    { label: "Satz", to: toSentence(sel) },
    { label: "Alles", to: { ...sel, start: 0, end: sel.full.length } },
  ];
  const same = (a: Selection) => selectedText(a) === text;
  const more = () => {
    close();
    Keyboard.dismiss();
    if (oneWord) tap(text, sel.full);
    else onTranslate(text);
  };
  return (
    // the bar springs up, the held text pops in (design review: the held word lifts)
    <Animated.View entering={SlideInDown.springify().damping(18).stiffness(200)} exiting={FadeOut.duration(120)}
      style={{ position: "absolute", left: 10, right: 10, bottom: (keyboard || bottom) + 10, paddingVertical: 12, paddingHorizontal: 14,
      borderRadius: R.lg, backgroundColor: C.surface, borderWidth: 1, borderColor: C.edge, gap: 12, elevation: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <View style={{ flex: 1, gap: 3 }}>
          <Animated.View key={text} entering={ZoomIn.springify().damping(13)} style={{ alignSelf: "flex-start" }}>
            <T numberOfLines={2} style={{ fontFamily: F.semibold, fontSize: S.body, lineHeight: 22, color: A.word.fg }}>„{text}“</T>
          </Animated.View>
          <Pressable onPress={more} hitSlop={6} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <T numberOfLines={3} style={{ flex: 1, color: en ? C.text : C.faint }}>{en ?? "…"}</T>
            <T v="meta" color={C.accent}>mehr ›</T>
          </Pressable>
        </View>
        <Tap onPress={close} label="Schließen" size={{ w: 24, h: 24 }}><Ionicons name="close" size={22} color={C.muted} /></Tap>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1, flexDirection: "row", borderRadius: R.md, backgroundColor: C.raised, padding: 3 }}>
          {scopes.map((s) => {
            const on = same(s.to);
            return (
              <Tap key={s.label} onPress={() => setSel(s.to)} style={{ flex: 1, alignItems: "center", justifyContent: "center", minHeight: 40, borderRadius: R.sm,
                backgroundColor: on ? C.ink : "transparent" }}>
                <T style={{ fontFamily: on ? F.semibold : F.regular, fontSize: S.sm, lineHeight: 19, color: on ? C.text : C.muted }}>{s.label}</T>
              </Tap>
            );
          })}
        </View>
        <Tap onPress={() => { close(); Keyboard.dismiss(); onTranslate(text, true); }}
          style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, minHeight: 46,
            borderRadius: R.md, backgroundColor: A.ask.fg }}>
          <Ionicons name="chatbubble-ellipses" size={16} color={C.ink} />
          <T style={{ fontFamily: F.bold, fontSize: S.sm, lineHeight: 19, color: C.ink }}>Frag</T>
        </Tap>
      </View>
    </Animated.View>
  );
}
