// One audio player for the whole app: a new sound stops the last one. Book clips play a stretch of a longer track
// (start/end in seconds); `onChange` reports playing / stopped for the play button.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { api, mediaUrl } from "./api";

let player: AudioPlayer | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let listener: ((playing: boolean) => void) | null = null;
let modeSet = false;

export function stop() {
  if (timer) clearInterval(timer);
  timer = null;
  try { player?.pause(); player?.remove(); } catch {}
  player = null;
  listener?.(false);
  listener = null;
}

export async function play(path: string, o: { start?: number; end?: number; rate?: number; onChange?: (playing: boolean) => void } = {}) {
  stop();
  if (!modeSet) {
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
    modeSet = true;
  }
  const p = createAudioPlayer({ uri: mediaUrl(path) }, { updateInterval: 100 });
  player = p;
  listener = o.onChange ?? null;
  if (o.rate && o.rate !== 1) p.setPlaybackRate(o.rate, "high");
  if (o.start) await p.seekTo(o.start).catch(() => {});
  if (player !== p) return; // another sound started while seeking
  p.play();
  listener?.(true);
  let started = false;
  timer = setInterval(() => {
    if (player !== p) return;
    if (p.playing) started = true;
    const pastEnd = o.end !== undefined && p.currentTime >= o.end;
    const finished = started && !p.playing && p.isLoaded && p.duration > 0 && p.currentTime >= p.duration - 0.25;
    if (pastEnd || finished) stop();
  }, 100);
}

/** A word or sentence read by a German voice (made on the PC on first ask, then kept). */
export async function say(text: string, onChange?: (playing: boolean) => void) {
  const { url } = await api.say(text);
  await play(url.replace(/^\/de-media\//, ""), { onChange });
}
