import { Text, type TextProps, type TextStyle } from "react-native";
import { C, F } from "../theme";

export const VARIANTS: Record<string, TextStyle> = {
  display: { fontFamily: F.bold, fontSize: 28, lineHeight: 33, color: C.text, letterSpacing: -0.5 },
  title: { fontFamily: F.bold, fontSize: 20, lineHeight: 25, color: C.text },
  heading: { fontFamily: F.semibold, fontSize: 16, lineHeight: 21, color: C.text },
  body: { fontFamily: F.regular, fontSize: 15, lineHeight: 21, color: C.text },
  small: { fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: C.muted },
  // mono: labels, counts, metadata
  label: { fontFamily: F.monoBold, fontSize: 11, letterSpacing: 1.2, textTransform: "uppercase", color: C.muted },
  meta: { fontFamily: F.mono, fontSize: 12, color: C.muted },
};

export type Variant = keyof typeof VARIANTS;

/** All text in the app goes through this, so fonts stay consistent. */
export function T({ v = "body", color, style, ...rest }: TextProps & { v?: Variant; color?: string }) {
  return <Text {...rest} style={[VARIANTS[v], color ? { color } : null, style]} />;
}
