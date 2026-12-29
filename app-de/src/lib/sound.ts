// One audio player for the whole app: a new sound stops the last one. Book clips play a stretch of a longer track
// (start/end in seconds). `onChange` reports loading → playing → idle, so every play button can show a spinner while
// the audio is made or downloaded (a word's first tap waits for the PC to make it: a second or three).
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { api, mediaUrl } from "./api";
import { getPref, setPref } from "./prefs";

export type PlayState = "idle" | "loading" | "playing" | "paused";

let player: AudioPlayer | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let listener: ((s: PlayState) => void) | null = null;
let modeSet = false;
let paused = false;
let sub: { remove: () => void } | null = null;
let range: { start: number; end?: number } = { start: 0 };

export async function audioMode() {
  if (modeSet) return;
  await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
  modeSet = true;
}

export function stop() {
  if (timer) clearInterval(timer);
  timer = null;
  try { sub?.remove(); } catch {}
  sub = null;
  paused = false;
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
  // a recording on the phone (shadowing) plays from its file; everything else comes from the PC
  const p = createAudioPlayer({ uri: /^(file|content):/.test(path) ? path : mediaUrl(path) }, { updateInterval: 100 });
  player = p;
  range = { start: o.start ?? 0, end: o.end };
  // the end of the file: the player's own signal (the old check, position vs. duration, missed it on some mp3s whose
  // duration is reported a little long, and the button stayed on "Stopp": his bug report, 27 Dec)
  sub = p.addListener("playbackStatusUpdate", (st) => { if (st.didJustFinish && player === p) stop(); });
  if (o.rate && o.rate !== 1) p.setPlaybackRate(o.rate, "high");
  if (o.start) await p.seekTo(o.start).catch(() => {});
  if (player !== p) return; // another sound started while seeking
  p.play();
  let started = false;
  let still = 0; // ticks without progress while not paused (a stall, or an end that wasn't signalled)
  let last = -1;
  timer = setInterval(() => {
    if (player !== p) return;
    if (p.playing && !started) { started = true; listener?.("playing"); }
    if (started) o.onTime?.(p.currentTime);
    const pastEnd = o.end !== undefined && p.currentTime >= o.end;
    const finished = started && !p.playing && !paused && p.isLoaded && p.duration > 0 && p.currentTime >= p.duration - 0.6;
    still = started && !paused && !p.playing && p.currentTime === last ? still + 1 : 0;
    last = p.currentTime;
    if (pastEnd || finished || still > 25) stop();
  }, 100);
}

/** Controls for whatever is playing (the audio bar): pause/resume, jump to a point, speed. Times are seconds within
 *  the clip (0 = its start). */
export function pause() { if (player && !paused) { player.pause(); paused = true; listener?.("paused"); } }
export function resume() { if (player && paused) { player.play(); paused = false; listener?.("playing"); } }
export function seek(t: number) {
  if (!player) return;
  const end = range.end ?? (player.duration || 0);
  player.seekTo(Math.max(range.start, Math.min(range.start + t, end - 0.1))).catch(() => {});
}
export function setRate(r: number) { try { player?.setPlaybackRate(r, "high"); } catch {} }
/** Where the clip is: position and length in seconds (0 = its start). */
export function position() {
  if (!player) return { t: 0, len: 0 };
  const end = range.end ?? player.duration ?? 0;
  return { t: Math.max(0, player.currentTime - range.start), len: Math.max(0, end - range.start) };
}

// words and sentences already made on the PC: text → url (so a second tap, or a tap after prefetch, is instant)
export type WordTime = { w: string; s: number; e: number };
const made = new Map<string, Promise<string>>();
const times = new Map<string, WordTime[]>(); // word timings for karaoke (sentences made since 29 Dec)
const urlFor = (text: string) => {
  let u = made.get(text);
  if (!u) {
    u = api.say(text).then((r) => { if (r.words?.length) times.set(text, r.words); return r.url.replace(/^\/de-media\//, ""); });
    u.catch(() => made.delete(text));
    made.set(text, u);
  }
  return u;
};

/** Ask the PC to make a word's audio before it's tapped (the word popup does this when it opens). */
export function prefetch(text: string) { urlFor(text).catch(() => {}); }

/** A word or sentence read by a German voice (made on the PC on first ask, then kept). */
export async function say(text: string, onChange?: (s: PlayState) => void, rate?: number) {
  stop();
  onChange?.("loading");
  try {
    const path = await urlFor(text);
    await play(path, { onChange, rate });
  } catch (e) {
    onChange?.("idle");
    throw e;
  }
}

/** When each word of a sentence is spoken: the voice's own timings, or (older audio) the length spread over the words
 *  by their number of letters. */
export function timesOf(text: string, len: number): WordTime[] {
  const t = times.get(text);
  if (t) return t;
  const words = text.split(/\s+/).filter(Boolean);
  const total = words.reduce((n, w) => n + w.length + 1, 0) || 1;
  let at = 0.15;
  const span = Math.max(0.5, len - 0.3);
  return words.map((w) => { const s = at; at += ((w.length + 1) / total) * span; return { w, s, e: at }; });
}

// 0.8× for listening practice: one switch for all clips, kept on the phone (design review: remember the speed)
export const isSlow = () => getPref("slow");
export const setSlow = (v: boolean) => setPref("slow", v);
