import { Ionicons } from "@expo/vector-icons";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { C, F, R } from "../theme";
import { T } from "./T";

type Props = {
  label?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  kind?: "primary" | "secondary" | "ghost";
  size?: "md" | "sm";
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
};

export function Button({ label, icon, onPress, kind = "primary", size = "md", style, disabled }: Props) {
  const bg = kind === "primary" ? C.accent : kind === "secondary" ? C.raised : "transparent";
  const fg = kind === "primary" ? C.onAccent : C.text;
  const h = size === "md" ? 46 : 34;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        { height: h, borderRadius: R.md, backgroundColor: bg, paddingHorizontal: label ? (size === "md" ? 20 : 14) : 0, width: label ? undefined : h,
          alignItems: "center", justifyContent: "center", opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
        style,
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {icon ? <Ionicons name={icon} size={size === "md" ? 19 : 16} color={fg} /> : null}
        {label ? <T style={{ fontFamily: F.bold, fontSize: size === "md" ? 16 : 14, color: fg }}>{label}</T> : null}
      </View>
    </Pressable>
  );
}
