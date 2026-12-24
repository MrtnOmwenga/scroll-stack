// The German app's look: Scroll Stack's ink background, fonts and shapes, with its own accent (warm amber) so the two
// apps are easy to tell apart, and one colour per gender (der / die / das) used wherever a noun is shown.
export const C = {
  ink: "#0A0B0F",      // app background
  surface: "#13151B",  // sheets, cards
  raised: "#1C1F27",   // inputs, secondary buttons
  line: "#272B35",
  text: "#ECEDF1",
  muted: "#8A8F9D",
  faint: "#5A5F6C",
  accent: "#FFC53D",   // buttons, active states
  onAccent: "#0A0B0F",
  good: "#34D399",
  bad: "#FF5C6C",
  goodSoft: "#11261F", // backgrounds behind a right / wrong answer
  badSoft: "#2A1519",
} as const;

/** der = blue, die = red, das = green (the usual learner colours). */
export const G = { der: "#5AA9FF", die: "#FF6B8B", das: "#34D399" } as const;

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
