// Small sounds (and a short vibration) for right / wrong / step done (made with ffmpeg, bundled with the app). Their own players, so they
// never cut off a clip. Can be switched off in Karte → Einstellungen (kept on the phone).
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { buzz } from "./haptics";
import { audioMode } from "./sound";
import { getPref } from "./prefs";

const FILES = {
  right: require("../../assets/sfx/right.mp3"),
  wrong: require("../../assets/sfx/wrong.mp3"),
  done: require("../../assets/sfx/done.mp3"),
} as const;
const players: Partial<Record<keyof typeof FILES, AudioPlayer>> = {};

export async function sfx(name: keyof typeof FILES) {
  buzz(name);
  if (!getPref("sounds")) return;
  try {
    await audioMode();
    const p = players[name] ?? (players[name] = createAudioPlayer(FILES[name]));
    await p.seekTo(0);
    p.volume = 0.6;
    p.play();
  } catch {}
}
