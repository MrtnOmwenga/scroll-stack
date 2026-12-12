import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";

export const inter = loadInter("normal", { weights: ["400", "600", "800", "900"], subsets: ["latin"] }).fontFamily;
export const mono = loadMono("normal", { weights: ["400", "700"], subsets: ["latin"] }).fontFamily;

export const C = {
  bg: "#0b0d14",
  panel: "#141826",
  panel2: "#1b2133",
  text: "#f2f4f8",
  muted: "#9aa1b5",
  good: "#3ddc97",
  bad: "#ff5d6c",
};

export const FPS = 30;
export const W = 1080;
export const H = 1920;
// Keep content out of the zones the phone UI covers (bottom actions/caption, right rail).
export const SAFE = { top: 170, bottom: 330, left: 70, right: 150 };
export const PAD_S = 0.35; // silence after each scene's narration
