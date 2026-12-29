// Deutsch: Martin's German course as an app (Motive A2, continued from the laptop sessions).
// Three tabs: Start (the home screen, where the app opens; "Los geht's" opens the tutor chat, full screen, which guides
// through today's plan), Lesen (topics from his life: scene, story, translation, role-play), Karte (the way to A2 and settings). Tabs stay mounted, so switching never loses a
// half-answered card.
import { Ionicons } from "@expo/vector-icons";
import { JetBrainsMono_400Regular, JetBrainsMono_700Bold } from "@expo-google-fonts/jetbrains-mono";
import { SpaceGrotesk_400Regular, SpaceGrotesk_500Medium, SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold, useFonts } from "@expo-google-fonts/space-grotesk";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { BlurTargetView } from "expo-blur";
import { AppState, BackHandler, Keyboard, StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "./src/components/T";
import { Tap } from "./src/components/Tap";
import { BlurCtx } from "./src/lib/blur";
import { en } from "./src/lib/prefs";
import { UpdateBanner } from "./src/components/UpdateBanner";
import { SelectionCtx, WordTap, type Selection } from "./src/learn/DeText";
import { SelectionBar } from "./src/learn/SelectionBar";
import { TranslateSheet } from "./src/learn/TranslateSheet";
import type { Mode, Topic } from "./src/lib/types";
import { HomeScreen } from "./src/screens/HomeScreen";
import { WordPopup } from "./src/learn/WordPopup";
import { syncBundle } from "./src/lib/bundle";
import { flush } from "./src/lib/offline";
import { loadWords } from "./src/lib/words";
import { LesenScreen } from "./src/screens/LesenScreen";
import { TopicScreen } from "./src/topic/TopicScreen";
import { TutorScreen } from "./src/tutor/TutorScreen";
import { KarteScreen } from "./src/screens/KarteScreen";
import { C, F, S } from "./src/theme";

SplashScreen.preventAutoHideAsync().catch(() => {});

type Tab = "start" | "lesen" | "karte";
const TABS: { id: Tab; label: string; en: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: "start", label: "Start", en: "home", icon: "home-outline" },
  { id: "lesen", label: "Lesen", en: "read & listen", icon: "book-outline" },
  { id: "karte", label: "Karte", en: "map & settings", icon: "map-outline" },
];

export default function App() {
  const [fontsReady] = useFonts({
    SpaceGrotesk_400Regular, SpaceGrotesk_500Medium, SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold,
    JetBrainsMono_400Regular, JetBrainsMono_700Bold,
  });
  useEffect(() => { if (fontsReady) SplashScreen.hideAsync().catch(() => {}); }, [fontsReady]);
  if (!fontsReady) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <StatusBar style="light" />
          <Main />
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

function Main() {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>("start");
  // a round in progress (opened from Start): its mode, and a counter so the same mode twice still starts fresh
  const [session, setSession] = useState<{ mode: Mode | "resume"; n: number } | null>(null);
  // a topic from Lesen & Hören, open full screen (a Topic just written, or the id of one from the list)
  const [topic, setTopic] = useState<{ t: Topic | string; n: number } | null>(null);
  const inLesson = (tab === "start" && !!session) || (tab === "lesen" && !!topic);
  const [word, setWord] = useState<{ word: string; sentence: string } | null>(null);
  const [held, setHeld] = useState<{ text: string; ask?: boolean } | null>(null);
  const [sel, setSel] = useState<Selection | null>(null);
  const blurRef = useRef<ComponentRef<typeof View>>(null);
  // a round or topic asks before it closes on Back (set by TutorScreen / TopicScreen through their onExit)
  const back = useRef({ word, held, sel, session, topic, tab });
  back.current = { word, held, sel, session, topic, tab };

  // Android Back goes up one level (design review: it could leave the app from inside a topic or a round):
  // a popup or selection → closed; a round or topic → back to its list; another tab → Start; on Start → the system's.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      const b = back.current;
      if (b.word) { setWord(null); return true; }
      if (b.held) { setHeld(null); return true; }
      if (b.sel) { setSel(null); return true; }
      if (b.tab === "start" && b.session) { setSession(null); return true; }
      if (b.tab === "lesen" && b.topic) { setTopic(null); return true; }
      if (b.tab !== "start") { setTab("start"); return true; }
      return false;
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    loadWords();
    flush();
    syncBundle(); // the offline bundle, for when the PC is off (at most every few hours)
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") { flush(); syncBundle(); } });
    return () => sub.remove();
  }, []);

  return (
    <WordTap.Provider value={(w, s) => { Keyboard.dismiss(); setWord({ word: w, sentence: s }); }}>
    <SelectionCtx.Provider value={{ sel, setSel }}>
    <BlurCtx.Provider value={blurRef}>
      <View style={{ flex: 1, backgroundColor: C.ink }}>
      <BlurTargetView ref={blurRef} style={{ flex: 1, backgroundColor: C.ink, paddingTop: insets.top }}>
        <View style={{ flex: 1, paddingBottom: inLesson ? insets.bottom : 0 }}>
          {TABS.map((t) => (
            <View key={t.id} style={[StyleSheet.absoluteFill, { display: tab === t.id ? "flex" : "none" }]}>
              {t.id === "start" ? (
                session ? <TutorScreen key={session.n} active={tab === "start"} start={session.mode} onExit={() => setSession(null)} />
                  : <HomeScreen active={tab === "start"} onStart={(mode) => setSession({ mode, n: Date.now() })} onMap={() => setTab("karte")} />
              ) : t.id === "lesen" ? (
                topic ? <TopicScreen key={topic.n} start={topic.t} onExit={() => setTopic(null)} />
                  : <LesenScreen active={tab === "lesen"} onOpen={(x) => setTopic({ t: x, n: Date.now() })} />
              ) : <KarteScreen active={tab === "karte"} />}
            </View>
          ))}
        </View>
        <View style={[styles.nav, { paddingBottom: insets.bottom }, inLesson && { display: "none" }]}>
          {TABS.map((t) => (
            <Tap key={t.id} onPress={() => setTab(t.id)} label={t.label} accessibilityState={{ selected: tab === t.id }} style={styles.tab}>
              <Ionicons name={t.icon} size={22} color={tab === t.id ? C.accent : C.muted} />
              <T style={{ fontFamily: F.medium, fontSize: S.xs, lineHeight: 16, color: tab === t.id ? C.accent : C.muted }}>{t.label}</T>
              {en(t.en) ? <T style={{ fontFamily: F.regular, fontSize: S.xs, lineHeight: 15, color: C.faint }}>{t.en}</T> : null}
            </Tap>
          ))}
        </View>
      </BlurTargetView>
        <UpdateBanner bottom={(inLesson ? 0 : 66) + insets.bottom} />
        <WordPopup word={word?.word ?? null} sentence={word?.sentence ?? ""} onClose={() => setWord(null)} />
        <SelectionBar bottom={(inLesson ? 0 : 66) + insets.bottom} onTranslate={(text, ask) => setHeld({ text, ask })} />
        <TranslateSheet text={held?.text ?? null} ask={held?.ask} onClose={() => setHeld(null)} />
      </View>
    </BlurCtx.Provider>
    </SelectionCtx.Provider>
    </WordTap.Provider>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: "row", borderTopWidth: 1, borderColor: C.line, backgroundColor: C.ink },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 8, gap: 2, minHeight: 56 },
});
