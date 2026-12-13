import { useEffect, useRef } from "react";
import { Animated, Easing, View } from "react-native";
import { C } from "../theme";
import { T } from "./T";

const BARS = [
  { w: 1, color: C.accent },
  { w: 0.78, color: C.text },
  { w: 0.56, color: C.faint },
];

/** The brand loader: three bars stacking up, one after another (the logo, animated). */
export function Loader({ size = 34, label }: { size?: number; label?: string }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: 1400, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, []);
  const h = size * 0.2;
  return (
    <View style={{ alignItems: "center", gap: 14 }}>
      <View style={{ width: size, height: h * 3 + 6, justifyContent: "flex-end", gap: 3 }}>
        {BARS.map((b, i) => {
          // each bar drops in at its own moment, everything clears at the end of the cycle
          const at = 0.12 + (2 - i) * 0.16;
          const opacity = t.interpolate({ inputRange: [0, at, at + 0.1, 0.85, 1], outputRange: [0, 0, 1, 1, 0] });
          const translateY = t.interpolate({ inputRange: [0, at, at + 0.1, 1], outputRange: [-h * 2, -h * 2, 0, 0] });
          return (
            <Animated.View
              key={i}
              style={{ width: size * b.w, height: h, borderRadius: h / 2, backgroundColor: b.color, opacity, transform: [{ translateY }] }}
            />
          );
        })}
      </View>
      {label ? <T v="label">{label}</T> : null}
    </View>
  );
}

/** The static mark, for headers and empty states. */
export function Logo({ size = 22 }: { size?: number }) {
  const h = size * 0.2;
  return (
    <View style={{ width: size, gap: 2.5 }}>
      {[...BARS].reverse().map((b, i) => (
        <View key={i} style={{ width: size * b.w, height: h, borderRadius: h / 2, backgroundColor: b.color }} />
      ))}
    </View>
  );
}
