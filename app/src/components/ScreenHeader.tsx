import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { C } from "../theme";
import { Logo } from "./Loader";
import { T } from "./T";

/** Top bar for full-page screens: back (or the logo on tab roots), a title, an optional action on the right. */
export function ScreenHeader({ title, onBack, right }: { title: string; onBack?: () => void; right?: ReactNode }) {
  return (
    <View style={{ height: 52, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, borderBottomWidth: 1, borderColor: C.line }}>
      <View style={{ width: 40 }}>
        {onBack ? (
          <Pressable onPress={onBack} hitSlop={12}><Ionicons name="chevron-back" size={26} color={C.text} /></Pressable>
        ) : (
          <Logo size={20} />
        )}
      </View>
      <T v="heading" style={{ flex: 1, textAlign: "center" }} numberOfLines={1}>{title}</T>
      <View style={{ width: 40, alignItems: "flex-end" }}>{right}</View>
    </View>
  );
}
