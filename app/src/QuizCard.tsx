import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "./api";
import type { QuizItem } from "./types";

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
      <Text style={styles.kicker}>QUICK CHECK · {item.concept}</Text>
      <Text style={styles.q}>{item.question}</Text>
      {item.choices.map((c, i) => {
        const right = result && i === result.answer;
        const wrong = result && i === picked && !result.correct;
        return (
          <Pressable key={i} onPress={() => choose(i)} style={[styles.choice, right && styles.right, wrong && styles.wrong, picked === i && !result && styles.picked]}>
            <Text style={styles.choiceText}>{c}</Text>
          </Pressable>
        );
      })}
      {result ? (
        <View style={styles.result}>
          <Text style={[styles.verdict, { color: result.correct ? "#3ddc97" : "#ff5d6c" }]}>{result.correct ? "Nailed it." : "Not quite."}</Text>
          <Text style={styles.why}>{result.why}</Text>
          <Text style={styles.swipe}>swipe up to keep going</Text>
        </View>
      ) : (
        <Text style={styles.swipe}>tap an answer · from memory, no peeking</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%", backgroundColor: "#10131d", justifyContent: "center", paddingHorizontal: 24 },
  kicker: { color: "#7aa2ff", fontWeight: "800", letterSpacing: 1, fontSize: 12, marginBottom: 12 },
  q: { color: "#fff", fontSize: 22, fontWeight: "800", lineHeight: 30, marginBottom: 22 },
  choice: { backgroundColor: "#1b2133", borderRadius: 14, padding: 16, marginBottom: 10, borderWidth: 2, borderColor: "transparent" },
  picked: { borderColor: "#7aa2ff" },
  right: { borderColor: "#3ddc97", backgroundColor: "#11261f" },
  wrong: { borderColor: "#ff5d6c", backgroundColor: "#2a1519" },
  choiceText: { color: "#fff", fontSize: 16, lineHeight: 22 },
  result: { marginTop: 12 },
  verdict: { fontWeight: "900", fontSize: 18 },
  why: { color: "#c9cee0", fontSize: 15, marginTop: 6, lineHeight: 21 },
  swipe: { color: "#6f7690", marginTop: 18, textAlign: "center", fontSize: 13 },
});
