// Deutsch: Martin's German course as an app (Motive A2, continued from the laptop sessions).
// Three tabs: Lernen (rounds of cards, the default and where the app opens), Fragen (talks with the tutor),
// Karte (progress and settings). Tabs stay mounted, so switching never loses a half-answered card.
import { Ionicons } from "@expo/vector-icons";
import { JetBrainsMono_400Regular, JetBrainsMono_700Bold } from "@expo-google-fonts/jetbrains-mono";
import { SpaceGrotesk_400Regular, SpaceGrotesk_500Medium, SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold, useFonts } from "@expo-google-fonts/space-grotesk";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { AppState, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "./src/components/T";
import { UpdateBanner } from "./src/components/UpdateBanner";
import { WordTap } from "./src/learn/DeText";
import { LearnScreen } from "./src/learn/LearnScreen";
import { WordPopup } from "./src/learn/WordPopup";
import { flush } from "./src/lib/offline";
import { loadWords } from "./src/lib/words";
import { FragenScreen } from "./src/screens/FragenScreen";
import { KarteScreen } from "./src/screens/KarteScreen";
import { C, F } from "./src/theme";

SplashScreen.preventAutoHideAsync().catch(() => {});

type Tab = "lernen" | "fragen" | "karte";
const TABS: { id: Tab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: "lernen", label: "Lernen", icon: "layers-outline" },
  { id: "fragen", label: "Fragen", icon: "chatbubbles-outline" },
  { id: "karte", label: "Karte", icon: "map-outline" },
];

export default function App() {
  const [fontsReady] = useFonts({
    SpaceGrotesk_400Regular, SpaceGrotesk_500Medium, SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold,
    JetBrainsMono_400Regular, JetBrainsMono_700Bold,
  });
  useEffect(() => { if (fontsReady) SplashScreen.hideAsync().catch(() => {}); }, [fontsReady]);
  if (!fontsReady) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Main />
    </SafeAreaProvider>
  );
}

function Main() {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>("lernen");
  const [word, setWord] = useState<{ word: string; sentence: string } | null>(null);

  useEffect(() => {
    loadWords();
    flush();
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") flush(); });
    return () => sub.remove();
  }, []);

  return (
    <WordTap.Provider value={(w, s) => setWord({ word: w, sentence: s })}>
      <View style={{ flex: 1, backgroundColor: C.ink, paddingTop: insets.top }}>
        <View style={{ flex: 1 }}>
          {TABS.map((t) => (
            <View key={t.id} style={[StyleSheet.absoluteFill, { display: tab === t.id ? "flex" : "none" }]}>
              {t.id === "lernen" ? <LearnScreen active={tab === "lernen"} /> : t.id === "fragen" ? <FragenScreen active={tab === "fragen"} /> : <KarteScreen active={tab === "karte"} />}
            </View>
          ))}
        </View>
        <View style={[styles.nav, { paddingBottom: insets.bottom }]}>
          {TABS.map((t) => (
            <Pressable key={t.id} onPress={() => setTab(t.id)} style={styles.tab}>
              <Ionicons name={t.icon} size={22} color={tab === t.id ? C.accent : C.faint} />
              <T style={{ fontFamily: F.medium, fontSize: 11, color: tab === t.id ? C.accent : C.faint }}>{t.label}</T>
            </Pressable>
          ))}
        </View>
        <UpdateBanner bottom={56 + insets.bottom} />
        <WordPopup word={word?.word ?? null} sentence={word?.sentence ?? ""} onClose={() => setWord(null)} />
      </View>
    </WordTap.Provider>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: "row", borderTopWidth: 1, borderColor: C.line, backgroundColor: C.ink },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 8, gap: 2 },
});
