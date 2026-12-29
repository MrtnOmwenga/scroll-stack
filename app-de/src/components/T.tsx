import { Text, type TextProps, type TextStyle } from "react-native";
import { C, F, S } from "../theme";

export const VARIANTS: Record<string, TextStyle> = {
  // the six sizes of the scale (theme S); learning content is body = 17 (Apple's default body size)
  display: { fontFamily: F.bold, fontSize: S.xl, lineHeight: 35, color: C.text, letterSpacing: -0.5 },
  title: { fontFamily: F.bold, fontSize: S.lg, lineHeight: 27, color: C.text },
  heading: { fontFamily: F.semibold, fontSize: S.body, lineHeight: 22, color: C.text },
  body: { fontFamily: F.regular, fontSize: S.body, lineHeight: 24, color: C.text },
  ui: { fontFamily: F.regular, fontSize: S.md, lineHeight: 21, color: C.text },
  small: { fontFamily: F.regular, fontSize: S.sm, lineHeight: 19, color: C.muted },
  // labels: sentence case, no tracked capitals (design review)
  label: { fontFamily: F.semibold, fontSize: S.xs, lineHeight: 16, color: C.muted },
  meta: { fontFamily: F.mono, fontSize: S.xs, lineHeight: 16, color: C.muted },
};

export type Variant = keyof typeof VARIANTS;

/** All text in the app goes through this, so fonts stay consistent. */
export function T({ v = "body", color, style, ...rest }: TextProps & { v?: Variant; color?: string }) {
  return <Text {...rest} style={[VARIANTS[v], color ? { color } : null, style]} />;
}
