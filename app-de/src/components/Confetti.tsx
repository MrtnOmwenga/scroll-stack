// A short burst of confetti when a step is done (plain Animated Views, about 1.8 s, then gone).
import { useEffect, useMemo, useRef } from "react";
import { Animated, Dimensions, Easing, StyleSheet, View } from "react-native";
import { C, G } from "../theme";

const COLOURS = [C.accent, G.der, G.die, G.das, "#C084FC", "#FFFFFF"];

export function Confetti({ count = 36 }: { count?: number }) {
  const { width, height } = Dimensions.get("window");
  const t = useRef(new Animated.Value(0)).current;
  const bits = useMemo(() => Array.from({ length: count }, (_, i) => ({
    x: Math.random() * width,
    drift: (Math.random() - 0.5) * 120,
    delay: Math.random() * 0.25,
    size: 6 + Math.random() * 6,
    spin: (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 540),
    colour: COLOURS[i % COLOURS.length],
    round: Math.random() > 0.6,
  })), [count, width]);
  useEffect(() => {
    Animated.timing(t, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [t]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {bits.map((b, i) => {
        const p = t.interpolate({ inputRange: [b.delay, 1], outputRange: [0, 1], extrapolate: "clamp" });
        return (
          <Animated.View key={i} style={{
            position: "absolute", left: b.x, top: -20, width: b.size, height: b.round ? b.size : b.size * 1.8,
            borderRadius: b.round ? b.size / 2 : 2, backgroundColor: b.colour,
            opacity: t.interpolate({ inputRange: [0, 0.75, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateY: p.interpolate({ inputRange: [0, 1], outputRange: [0, height * 0.75] }) },
              { translateX: p.interpolate({ inputRange: [0, 1], outputRange: [0, b.drift] }) },
              { rotate: p.interpolate({ inputRange: [0, 1], outputRange: ["0deg", `${b.spin}deg`] }) },
            ],
          }} />
        );
      })}
    </View>
  );
}
