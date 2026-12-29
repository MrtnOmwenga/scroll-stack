// Everything you tap: a Pressable with Android's ripple, a hit area of at least 48 dp (hitSlop around smaller visuals),
// a light vibration on press, and the button role for TalkBack (design review, 29 Dec).
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import { buzz } from "../lib/haptics";
import { C } from "../theme";

type Props = Omit<PressableProps, "style"> & {
  style?: StyleProp<ViewStyle> | ((s: { pressed: boolean }) => StyleProp<ViewStyle>);
  /** the visual's size: the hit area is grown to 48 dp around it */
  size?: { w?: number; h?: number };
  /** no vibration (things pressed many times in a row, like typing tiles) */
  quiet?: boolean;
  label?: string;
};

export function Tap({ style, size, quiet, label, onPress, hitSlop, ...rest }: Props) {
  const grow = (n?: number) => (n !== undefined && n < 48 ? Math.ceil((48 - n) / 2) : 0);
  const v = grow(size?.h), h = grow(size?.w);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      android_ripple={{ color: C.text + "22", borderless: false, foreground: true }}
      hitSlop={hitSlop ?? (v || h ? { top: v, bottom: v, left: h, right: h } : undefined)}
      onPress={(e) => { if (!quiet) buzz("tap"); onPress?.(e); }}
      style={({ pressed }) => [typeof style === "function" ? style({ pressed }) : style, pressed && { opacity: 0.85 }]}
      {...rest}
    />
  );
}
