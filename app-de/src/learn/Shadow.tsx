// Shadowing (design review, 29 Dec; the speaking habit from the Paul Noble course): after hearing a line, he says it
// himself. Hold to record (or tap to start and tap to stop), see his voice as a waveform while he speaks, then play the
// original and his own back to back. Nothing is uploaded: the recording stays on the phone and is replaced by the next.
import { Ionicons } from "@expo/vector-icons";
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { T } from "../components/T";
import { Tap } from "../components/Tap";
import { buzz } from "../lib/haptics";
import { play, say, stop, type PlayState } from "../lib/sound";
import { C, F, R, S } from "../theme";

const BARS = 48;

export function Shadow({ line }: { line: string }) {
  const rec = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const st = useAudioRecorderState(rec, 60);
  const [levels, setLevels] = useState<number[]>([]);
  const [mine, setMine] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);
  const [playing, setPlaying] = useState<"orig" | "mine" | null>(null);
  const run = useRef(0);

  // a new line: a fresh start
  useEffect(() => { setLevels([]); setMine(null); }, [line]);
  // while recording: one bar per reading (dB −60…0 → 0…1)
  useEffect(() => {
    if (!st.isRecording || st.metering === undefined) return;
    const v = Math.max(0, Math.min(1, (st.metering + 60) / 60));
    setLevels((l) => [...l, v].slice(-BARS));
  }, [st.isRecording, st.metering, st.durationMillis]);

  const start = async () => {
    stop();
    const p = await requestRecordingPermissionsAsync();
    if (!p.granted) { setDenied(true); return; }
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
    setLevels([]);
    setMine(null);
    await rec.prepareToRecordAsync();
    rec.record();
    buzz("tap");
  };
  const end = async () => {
    await rec.stop();
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
    setMine(rec.uri);
    buzz("tap");
  };

  /** The original, then his (or just one of them). */
  const hear = (which: "both" | "orig" | "mine") => {
    const me = ++run.current;
    const after = (next?: () => void) => (s: PlayState) => {
      if (run.current !== me) return;
      if (s === "idle") { setPlaying(null); next?.(); }
    };
    const playMine = () => { if (!mine) return; setPlaying("mine"); play(mine, { onChange: after() }).catch(() => setPlaying(null)); };
    if (which === "mine") return playMine();
    setPlaying("orig");
    say(line, after(which === "both" ? playMine : undefined)).catch(() => setPlaying(null));
  };

  if (denied) return <T v="small">To shadow, allow the microphone for Deutsch in the phone&apos;s settings.</T>;
  return (
    <View style={{ gap: 10, padding: 12, borderRadius: R.md, backgroundColor: C.raised }}>
      <T v="small" color={C.text}>Nachsprechen: say the line yourself, then compare.</T>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Tap onPress={st.isRecording ? end : start} label={st.isRecording ? "Aufnahme stoppen" : "Aufnehmen"}
          style={{ width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: st.isRecording ? C.bad : C.accent }}>
          <Ionicons name={st.isRecording ? "stop" : "mic"} size={24} color={st.isRecording ? "#fff" : C.onAccent} />
        </Tap>
        {/* his voice as it comes in: one bar per reading */}
        <View style={{ flex: 1, height: 44, flexDirection: "row", alignItems: "center", gap: 2 }} accessibilityLabel="Deine Aufnahme">
          {levels.length ? levels.map((v, i) => (
            <View key={i} style={{ flex: 1, height: Math.max(3, v * 44), borderRadius: 2, backgroundColor: st.isRecording ? C.bad : C.accent }} />
          )) : <T v="meta">{st.isRecording ? "…" : "Tippe auf das Mikrofon"}</T>}
        </View>
      </View>
      {mine && !st.isRecording ? (
        <Animated.View entering={FadeIn} style={{ flexDirection: "row", gap: 8 }}>
          <Btn icon="git-compare-outline" label="Beide" on={playing !== null} onPress={() => hear("both")} />
          <Btn icon="volume-high-outline" label="Original" on={playing === "orig"} onPress={() => hear("orig")} />
          <Btn icon="person-outline" label="Ich" on={playing === "mine"} onPress={() => hear("mine")} />
        </Animated.View>
      ) : null}
    </View>
  );
}

const Btn = ({ icon, label, on, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; on: boolean; onPress: () => void }) => (
  <Tap onPress={onPress} style={{ flex: 1, minHeight: 44, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", borderRadius: R.pill,
    borderWidth: 1, borderColor: on ? C.accent : C.edge }}>
    <Ionicons name={icon} size={16} color={on ? C.accent : C.text} />
    <T style={{ fontFamily: F.semibold, fontSize: S.sm, lineHeight: 19, color: on ? C.accent : C.text }}>{label}</T>
  </Tap>
);
