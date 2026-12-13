// Scroll Stack's look, in one place. The web pages (server/public/brand.css) use the same values.
//   ink background, one signal-lime accent, Space Grotesk for text, JetBrains Mono for labels and numbers.
export const C = {
  ink: "#0A0B0F",      // app background
  surface: "#13151B",  // sheets, cards
  raised: "#1C1F27",   // inputs, secondary buttons
  line: "#272B35",
  text: "#ECEDF1",
  muted: "#8A8F9D",
  faint: "#5A5F6C",
  accent: "#C6FF4A",   // brand: buttons, active states, loader
  onAccent: "#0A0B0F",
  like: "#FF3B6B",
  save: "#FFC53D",
  good: "#34D399",
  bad: "#FF5C6C",
} as const;

// Android picks the face by family name, so each weight is its own family (don't also set fontWeight)
export const F = {
  regular: "SpaceGrotesk_400Regular",
  medium: "SpaceGrotesk_500Medium",
  semibold: "SpaceGrotesk_600SemiBold",
  bold: "SpaceGrotesk_700Bold",
  mono: "JetBrainsMono_400Regular",
  monoBold: "JetBrainsMono_700Bold",
} as const;

export const R = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

export const shadow = { textShadowColor: "rgba(0,0,0,.6)", textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } };
