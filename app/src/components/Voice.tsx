// Voice notes in, replies read aloud out. Both run on the PC (whisper and Kokoro), so neither costs anything.
// - Hold the mic to record, slide left to cancel, let go to stop. The words land in the input box to check
//   and fix (jargon trips speech-to-text up), not sent straight away.
// - The speaker on a creator's reply reads it aloud in a voice matched to theirs. One reply plays at a time.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  RecordingPresets,
  createAudioPlayer,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  type AudioPlayer,
} from "expo-audio";
import { File } from "expo-file-system";
import { api, mediaUrl } from "../lib/api";
import { C, F } from "../theme";
import { T } from "./T";

const CANCEL_DX = -90; // slide this far left to cancel
const MIN_MS = 600; // shorter than this is a tap, not a note

export type VoiceNote = ReturnType<typeof useVoiceNote>;

/** `onText` gets the transcript; the caller adds it to whatever is already typed. */
export function useVoiceNote(onText: (text: string) => void) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [state, setState] = useState<"idle" | "recording" | "transcribing">("idle");
  const [cancelling, setCancelling] = useState(false);
  const [ms, setMs] = useState(0);
  const startX = useRef(0);
  const startedAt = useRef(0);
  const live = useRef(false); // recording started and not yet stopped
  const wantStop = useRef(false); // finger lifted while the recorder was still starting
  const cancelRef = useRef(false);

  useEffect(() => {
    if (state !== "recording") return;
    const t = setInterval(() => setMs(Date.now() - startedAt.current), 250);
    return () => clearInterval(t);
  }, [state]);

  const start = async () => {
    const perm = await requestRecordingPermissionsAsync();
    // the first time, Android asks for the microphone; that tap shouldn't also record
    if (!perm.granted) {
      Alert.alert("Microphone is off", "Allow the microphone for Scroll Stack in Android settings to record voice notes.");
      return;
    }
    if (wantStop.current) return;
    stopPlayback();
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    live.current = true;
    startedAt.current = Date.now();
    setMs(0);
    setState("recording");
    if (wantStop.current) void finish();
  };

  const finish = async () => {
    if (!live.current) return;
    live.current = false;
    const held = Date.now() - startedAt.current;
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    const uri = recorder.uri;
    const drop = cancelRef.current || held < MIN_MS;
    setCancelling(false);
    if (drop || !uri) {
      setState("idle");
      if (!cancelRef.current && held < MIN_MS) Alert.alert("Hold to record", "Keep holding the mic while you talk, then let go.");
      if (uri) new File(uri).delete();
      return;
    }
    setState("transcribing");
    try {
      const f = new File(uri);
      const { text } = await api.transcribe(await f.base64());
      f.delete();
      onText(text);
    } catch (e) {
      const msg = String(e).includes("couldn't hear") ? "Couldn't hear anything in that one. Try again a little closer to the phone." : "Couldn't turn that into text. Is the PC on?";
      Alert.alert("Voice note", msg);
    } finally {
      setState("idle");
    }
  };

  // touch handling for the mic: press to start, slide left to cancel, lift to stop
  const handlers = {
    onStartShouldSetResponder: () => state === "idle",
    onResponderTerminationRequest: () => false,
    onResponderGrant: (e: { nativeEvent: { pageX: number } }) => {
      startX.current = e.nativeEvent.pageX;
      cancelRef.current = false;
      wantStop.current = false;
      setCancelling(false);
      void start();
    },
    onResponderMove: (e: { nativeEvent: { pageX: number } }) => {
      const c = e.nativeEvent.pageX - startX.current < CANCEL_DX;
      cancelRef.current = c;
      setCancelling(c);
    },
    onResponderRelease: () => {
      wantStop.current = true;
      void finish();
    },
    onResponderTerminate: () => {
      cancelRef.current = true;
      wantStop.current = true;
      void finish();
    },
  };

  return { state, cancelling, seconds: Math.floor(ms / 1000), handlers };
}

/** Shown in place of the send button while the input is empty. */
export function MicButton({ voice, size = 32 }: { voice: VoiceNote; size?: number }) {
  const busy = voice.state === "transcribing";
  const rec = voice.state === "recording";
  return (
    <View
      {...voice.handlers}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Hold to record a voice note"
      style={[styles.mic, { width: size, height: size, borderRadius: size / 2 }, rec && styles.micLive, rec && voice.cancelling && { backgroundColor: C.raised }]}
    >
      {busy ? <ActivityIndicator size="small" color={C.onAccent} /> : <Ionicons name={rec && voice.cancelling ? "trash-outline" : "mic"} size={size * 0.56} color={rec && voice.cancelling ? C.bad : C.onAccent} />}
    </View>
  );
}

/** Covers the text box while recording or transcribing. */
export function RecordingBar({ voice, right = 0 }: { voice: VoiceNote; right?: number }) {
  if (voice.state === "idle") return null;
  const t = `${Math.floor(voice.seconds / 60)}:${String(voice.seconds % 60).padStart(2, "0")}`;
  return (
    <View style={[styles.bar, { right }]} pointerEvents="none">
      {voice.state === "transcribing" ? (
        <T v="small" style={styles.barText}>Turning it into text…</T>
      ) : (
        <>
          <View style={[styles.dot, voice.cancelling && { opacity: 0.3 }]} />
          <T style={styles.time}>{t}</T>
          <T v="small" style={[styles.barText, voice.cancelling && { color: C.bad }]}>{voice.cancelling ? "Let go to cancel" : "‹ Slide left to cancel"}</T>
        </>
      )}
    </View>
  );
}

// ---- read aloud: one shared player, so starting one reply stops another ----

type Playing = { key: string; phase: "loading" | "playing" } | null;
let playing: Playing = null;
let player: AudioPlayer | null = null;
const listeners = new Set<() => void>();
const set = (p: Playing) => {
  playing = p;
  listeners.forEach((l) => l());
};

export function stopPlayback() {
  player?.remove();
  player = null;
  set(null);
}

async function play(kind: "comment" | "message", id: number) {
  const key = `${kind}-${id}`;
  stopPlayback();
  set({ key, phase: "loading" });
  try {
    const { url } = await api.speak(kind, id);
    if (playing?.key !== key) return; // tapped something else meanwhile
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
    const p = createAudioPlayer({ uri: mediaUrl(url) });
    player = p;
    p.addListener("playbackStatusUpdate", (s) => {
      if (s.didJustFinish && player === p) stopPlayback();
    });
    p.play();
    set({ key, phase: "playing" });
  } catch {
    if (playing?.key === key) set(null);
    Alert.alert("Read aloud", "Couldn't read that one aloud. Is the PC on?");
  }
}

/** Speaker on a creator's reply. Tap to listen, tap again to stop. */
export function SpeakButton({ kind, id, size = 16 }: { kind: "comment" | "message"; id: number; size?: number }) {
  const now = useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => playing);
  const mine = now?.key === `${kind}-${id}` ? now.phase : null;
  return (
    <Pressable
      onPress={() => (mine ? stopPlayback() : play(kind, id))}
      hitSlop={10}
      accessibilityLabel={mine ? "Stop reading aloud" : "Read aloud"}
      style={styles.speak}
    >
      {mine === "loading" ? (
        <ActivityIndicator size="small" color={C.muted} style={{ transform: [{ scale: 0.7 }] }} />
      ) : (
        <Ionicons name={mine === "playing" ? "stop-circle-outline" : "volume-medium-outline"} size={size} color={mine ? C.accent : C.muted} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  mic: { backgroundColor: C.accent, alignItems: "center", justifyContent: "center" },
  micLive: { transform: [{ scale: 1.35 }] },
  bar: { position: "absolute", left: 0, top: 0, bottom: 0, right: 0, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, backgroundColor: C.raised, borderRadius: 22 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.bad },
  time: { fontFamily: F.monoBold, fontSize: 14, color: C.text },
  barText: { color: C.muted },
  speak: { height: 20, minWidth: 20, alignItems: "center", justifyContent: "center" },
});
