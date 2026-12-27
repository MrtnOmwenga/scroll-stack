// One audio player for the whole app: a new sound stops the last one. Book clips play a stretch of a longer track
// (start/end in seconds). `onChange` reports loading → playing → idle, so every play button can show a spinner while
// the audio is made or downloaded (a word's first tap waits for the PC to make it: a second or three).
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { api, mediaUrl } from "./api";

export type PlayState = "idle" | "loading" | "playing";

let player: AudioPlayer | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let listener: ((s: PlayState) => void) | null = null;
let modeSet = false;

export async function audioMode() {
  if (modeSet) return;
  await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
  modeSet = true;
}

export function stop() {
  if (timer) clearInterval(timer);
  timer = null;
  try { player?.pause(); player?.remove(); } catch {}
  player = null;
  listener?.("idle");
  listener = null;
}

export async function play(path: string, o: { start?: number; end?: number; rate?: number; onChange?: (s: PlayState) => void; onTime?: (t: number) => void } = {}) {
  stop();
  listener = o.onChange ?? null;
  listener?.("loading");
  await audioMode();
  const p = createAudioPlayer({ uri: mediaUrl(path) }, { updateInterval: 100 });
  player = p;
  if (o.rate && o.rate !== 1) p.setPlaybackRate(o.rate, "high");
  if (o.start) await p.seekTo(o.start).catch(() => {});
  if (player !== p) return; // another sound started while seeking
  p.play();
  let started = false;
  timer = setInterval(() => {
    if (player !== p) return;
    if (p.playing && !started) { started = true; listener?.("playing"); }
    if (started) o.onTime?.(p.currentTime);
    const pastEnd = o.end !== undefined && p.currentTime >= o.end;
    const finished = started && !p.playing && p.isLoaded && p.duration > 0 && p.currentTime >= p.duration - 0.25;
    if (pastEnd || finished) stop();
  }, 100);
}

// words and sentences already made on the PC: text → url (so a second tap, or a tap after prefetch, is instant)
const made = new Map<string, Promise<string>>();
const urlFor = (text: string) => {
  let u = made.get(text);
  if (!u) {
    u = api.say(text).then((r) => r.url.replace(/^\/de-media\//, ""));
    u.catch(() => made.delete(text));
    made.set(text, u);
  }
  return u;
};

/** Ask the PC to make a word's audio before it's tapped (the word popup does this when it opens). */
export function prefetch(text: string) { urlFor(text).catch(() => {}); }

/** A word or sentence read by a German voice (made on the PC on first ask, then kept). */
export async function say(text: string, onChange?: (s: PlayState) => void) {
  stop();
  onChange?.("loading");
  try {
    const path = await urlFor(text);
    await play(path, { onChange });
  } catch (e) {
    onChange?.("idle");
    throw e;
  }
}

// 0.8× for listening practice: one switch for all clips, kept while the app is open
let slow = false;
export const isSlow = () => slow;
export const setSlow = (v: boolean) => { slow = v; };
