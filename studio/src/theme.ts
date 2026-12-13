import { loadFont as loadSans } from "@remotion/google-fonts/SpaceGrotesk";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";

// the app's brand fonts (app/src/theme.ts): Space Grotesk for text, JetBrains Mono for code and labels
export const sans = loadSans("normal", { weights: ["400", "500", "700"], subsets: ["latin"] }).fontFamily;
export const mono = loadMono("normal", { weights: ["400", "700"], subsets: ["latin"] }).fontFamily;

export const C = {
  bg: "#0A0B0F",
  panel: "#13151B",
  panel2: "#1C1F27",
  text: "#ECEDF1",
  muted: "#8A8F9D",
  good: "#3ddc97",
  bad: "#ff5d6c",
};

export const FPS = 30;
export const W = 1080;
export const H = 1920;
// Keep content out of the zones the phone UI covers (bottom actions/caption, right rail).
export const SAFE = { top: 170, bottom: 330, left: 70, right: 150 };
export const PAD_S = 0.35; // silence after each scene's narration
