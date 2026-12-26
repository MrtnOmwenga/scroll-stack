// The German app's look: Scroll Stack's ink background, fonts and shapes, with its own accent (teal) and a colour per area so the two
// apps are easy to tell apart, and one colour per gender (der / die / das) used wherever a noun is shown.
export const C = {
  ink: "#0F1220",      // app background: deep blue-black (palette C, his pick 26 Dec: "dark, but colourful")
  surface: "#1A1F33",  // sheets, cards
  raised: "#252B45",   // inputs, secondary buttons
  line: "#2A3050",
  text: "#F1F5F9",
  muted: "#A3ABC4",
  faint: "#6B7390",
  accent: "#2DD4BF",   // teal: buttons, active states, the next step
  onAccent: "#04201B",
  good: "#34D399",
  bad: "#FF6B81",
  goodSoft: "#0F2A24", // backgrounds behind a right / wrong answer
  badSoft: "#2E1622",
} as const;

/** One colour per area, so each part of the app is recognisable at a glance. */
export const A = {
  next: { bg: "#14B8A6", fg: "#04201B" },     // the next step (teal)
  review: { bg: "#2A1F4D", fg: "#A78BFA" },   // reviews (purple)
  map: { bg: "#33220F", fg: "#FB923C" },      // the way to A2 (orange)
  mistakes: { bg: "#361626", fg: "#FF8FA8" }, // mistakes (pink)
  ask: { bg: "#13234A", fg: "#60A5FA" },      // the tutor (blue)
  word: { bg: "#2E2A12", fg: "#FACC15" },     // words, translations (yellow)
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
