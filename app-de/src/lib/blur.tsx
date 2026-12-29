// A soft blur behind popups (design review, 29 Dec: the held word lifts, the rest blurs a little). The app's content
// sits in a BlurTargetView (App.tsx); a popup puts a Backdrop behind itself, which blurs that content. Android 12+ gets
// the real blur; older phones get a plain dark veil.
import { BlurView } from "expo-blur";
import { createContext, useContext, type ComponentRef, type RefObject } from "react";
import { Pressable, StyleSheet, type View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

export const BlurCtx = createContext<RefObject<ComponentRef<typeof View> | null> | null>(null);

export function Backdrop({ onPress }: { onPress: () => void }) {
  const target = useContext(BlurCtx);
  return (
    <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(150)} style={StyleSheet.absoluteFill}>
      {target ? <BlurView blurTarget={target} blurMethod="dimezisBlurViewSdk31Plus" intensity={22} tint="dark" style={StyleSheet.absoluteFill} /> : null}
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(5,7,15,.45)" }]} onPress={onPress} accessibilityLabel="Schließen" />
    </Animated.View>
  );
}
