import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { T } from "../components/T";
import { C, F } from "../theme";
import { api } from "../lib/api";
import type { QuizItem } from "../lib/types";

export function QuizCard({ item, height }: { item: QuizItem; height: number }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [result, setResult] = useState<{ correct: boolean; answer: number; why: string } | null>(null);

  const choose = async (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    try {
      setResult(await api.answer(item.id, i));
    } catch {
      setPicked(null);
    }
  };

  return (
    <View style={[styles.wrap, { height }]}>
      <T style={styles.kicker}>QUICK CHECK · {item.concept}</T>
      <T style={styles.q}>{item.question}</T>
      {item.choices.map((c, i) => {
        const right = result && i === result.answer;
        const wrong = result && i === picked && !result.correct;
        return (
          <Pressable key={i} onPress={() => choose(i)} style={[styles.choice, right && styles.right, wrong && styles.wrong, picked === i && !result && styles.picked]}>
            <T style={styles.choiceText}>{c}</T>
          </Pressable>
        );
      })}
      {result ? (
        <View style={styles.result}>
          <T style={[styles.verdict, { color: result.correct ? C.good : C.bad }]}>{result.correct ? "Nailed it." : "Not quite."}</T>
          <T style={styles.why}>{result.why}</T>
          <T style={styles.swipe}>swipe up to keep going</T>
        </View>
      ) : (
        <T style={styles.swipe}>tap an answer · from memory, no peeking</T>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%", backgroundColor: C.ink, justifyContent: "center", paddingHorizontal: 24 },
  kicker: { color: C.accent, fontFamily: F.monoBold, letterSpacing: 1, fontSize: 11, marginBottom: 12 },
  q: { color: C.text, fontSize: 22, fontFamily: F.bold, lineHeight: 30, marginBottom: 22 },
  choice: { backgroundColor: C.raised, borderRadius: 14, padding: 16, marginBottom: 10, borderWidth: 2, borderColor: "transparent" },
  picked: { borderColor: C.accent },
  right: { borderColor: C.good, backgroundColor: C.goodSoft },
  wrong: { borderColor: C.bad, backgroundColor: C.badSoft },
  choiceText: { color: C.text, fontSize: 16, lineHeight: 22 },
  result: { marginTop: 12 },
  verdict: { fontFamily: F.bold, fontSize: 18 },
  why: { color: C.muted, fontSize: 15, marginTop: 6, lineHeight: 21 },
  swipe: { color: C.faint, marginTop: 18, textAlign: "center", fontSize: 13 },
});
