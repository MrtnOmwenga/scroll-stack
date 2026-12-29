import { Ionicons } from "@expo/vector-icons";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { C, F, R, S } from "../theme";
import { en as hint } from "../lib/prefs";
import { T } from "./T";

type Props = {
  label?: string;
  /** a small English line under the German label (navigation help) */
  en?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  kind?: "primary" | "secondary" | "ghost";
  size?: "md" | "sm";
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
};

export function Button({ label, en, icon, onPress, kind = "primary", size = "md", style, disabled }: Props) {
  const bg = kind === "primary" ? C.accent : kind === "secondary" ? C.raised : "transparent";
  const fg = kind === "primary" ? C.onAccent : C.text;
  // minimum heights, so large system fonts grow the button instead of clipping it; small buttons keep a 48 dp hit area
  const h = size === "md" ? (en ? 52 : 48) : 36;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={h < 48 ? (48 - h) / 2 : undefined}
      android_ripple={{ color: "#ffffff22", foreground: true }}
      style={({ pressed }) => [
        { minHeight: h, borderRadius: R.md, backgroundColor: bg, paddingHorizontal: label ? (size === "md" ? 20 : 14) : 0, width: label ? undefined : h,
          alignItems: "center", justifyContent: "center", opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
        style,
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {icon ? <Ionicons name={icon} size={size === "md" ? 19 : 16} color={fg} /> : null}
        {label ? (
          <View style={{ alignItems: "center" }}>
            <T style={{ fontFamily: F.bold, fontSize: size === "md" ? S.body : S.sm, lineHeight: size === "md" ? 22 : 19, color: fg }} numberOfLines={1}>{label}</T>
            {en && hint(en) ? <T style={{ fontFamily: F.regular, fontSize: S.xs, lineHeight: 16, color: fg, opacity: 0.75 }}>{en}</T> : null}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}
