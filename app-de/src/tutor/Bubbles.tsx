// The pieces of the tutor chat: the tutor's avatar and bubbles, his own bubbles, the tutor's rich text (*German* in
// italics, tappable; **bold**), a drop-in animation for new messages and cards, and the "typing" dots.
import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Easing, Image, View } from "react-native";
import { T } from "../components/T";
import { DeText } from "../learn/DeText";
import { A, C, F, R } from "../theme";

const AVATAR = require("../../assets/tutor.png");

export function Avatar({ size = 28 }: { size?: number }) {
  return <Image source={AVATAR} style={{ width: size, height: size, borderRadius: size / 2 }} accessibilityLabel="Tutor" />;
}

/** New messages slide up and fade in; cards drop in with a small bounce (like the design on the canvas). */
export function Appear({ children, card }: { children: ReactNode; card?: boolean }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    (card ? Animated.spring(v, { toValue: 1, friction: 7, tension: 70, useNativeDriver: true })
      : Animated.timing(v, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true })).start();
  }, [v, card]);
  const dy = v.interpolate({ inputRange: [0, 1], outputRange: [card ? -18 : 12, 0] });
  return <Animated.View style={{ opacity: v, transform: [{ translateY: dy }] }}>{children}</Animated.View>;
}

/** A tutor message: the avatar, then a bubble (a card has a border and more room). */
/** `bad`: something he got wrong is in it: a gentle red frame, so a mistake is seen at a glance (his wish, 28 Dec). */
export function TutorBubble({ children, card, faded, bad }: { children: ReactNode; card?: boolean; faded?: boolean; bad?: boolean }) {
  return (
    <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start", opacity: faded ? 0.6 : 1 }}>
      <Avatar />
      <View style={{ flex: 1, minWidth: 0, backgroundColor: bad ? C.badSoft : C.surface, borderRadius: R.lg, borderTopLeftRadius: 4,
        paddingVertical: card ? 12 : 9, paddingHorizontal: 12, gap: card ? 10 : 4, borderWidth: card || bad ? 1 : 0,
        borderColor: bad ? C.bad + "55" : C.line }}>
        {children}
      </View>
    </View>
  );
}

/** His message (a note sent with answers gets a small label). */
export function MeBubble({ text, note, faded }: { text: string; note?: boolean; faded?: boolean }) {
  return (
    <View style={{ alignSelf: "flex-end", maxWidth: "82%", opacity: faded ? 0.6 : 1, gap: 2 }}>
      {note ? <T v="meta" color={A.word.fg} style={{ alignSelf: "flex-end" }}>Notiz zur Aufgabe · note</T> : null}
      <View style={{ backgroundColor: A.next.bg, borderRadius: R.lg, borderTopRightRadius: 4, paddingVertical: 9, paddingHorizontal: 12 }}>
        <T style={{ fontFamily: F.semibold, color: C.onAccent }}>{text}</T>
      </View>
    </View>
  );
}

/** A small caps label at the top of a card ("WARM-UP · 5 SÄTZE"). */
export function Label({ children, color = C.accent }: { children: ReactNode; color?: string }) {
  return <T style={{ fontFamily: F.semibold, fontSize: 11, lineHeight: 14, letterSpacing: 0.6, color }}>{children}</T>;
}

/** Tutor text: *italics* for German (tappable for meanings), **bold** kept as bold; line breaks kept. */
export function Rich({ text, color }: { text: string; color?: string }) {
  const parts = text.split(/(~~[^~\n]+~~|\*\*[^*]+\*\*|\*[^*\n]+\*)/);
  return (
    <T color={color}>
      {parts.map((p, i) =>
        p.startsWith("~~") && p.endsWith("~~") && p.length > 4 ? <DeText key={i} inline holdOnly style={{ textDecorationLine: "line-through" }} color={C.bad + "CC"}>{p.slice(2, -2)}</DeText>
        : p.startsWith("**") && p.endsWith("**") ? <DeText key={i} inline holdOnly style={{ fontFamily: F.bold }} color={color}>{p.slice(2, -2)}</DeText>
        : p.startsWith("*") && p.endsWith("*") && p.length > 2 ? <DeText key={i} inline style={{ fontStyle: "italic" }} color={C.accent}>{p.slice(1, -1)}</DeText>
        : p ? <DeText key={i} inline holdOnly color={color}>{p}</DeText> : null,
      )}
    </T>
  );
}

/** Three dots while the tutor is checking or writing. */
export function Typing() {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(v, { toValue: 3, duration: 1200, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
      <Avatar />
      <View style={{ flexDirection: "row", gap: 5, backgroundColor: C.surface, borderRadius: R.lg, borderTopLeftRadius: 4, paddingVertical: 13, paddingHorizontal: 14 }}>
        {[0, 1, 2].map((i) => (
          <Animated.View key={i} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: C.muted,
            opacity: v.interpolate({ inputRange: [i, i + 0.5, i + 1], outputRange: [0.3, 1, 0.3], extrapolate: "clamp" }) }} />
        ))}
      </View>
    </View>
  );
}
