// Cards that show something (the listening clip is in Listen.tsx): a reading text, a grammar pattern, new words, a short note.
// Clip, read and pattern can carry a question; then they're answered like the others.
import { useEffect } from "react";
import { WordPic } from "../../components/WordPic";
import { picFor } from "../../lib/words";
import { Pressable, View } from "react-native";
import { T } from "../../components/T";
import { prefetch } from "../../lib/sound";
import { C, F, G, R, S } from "../../theme";
import { DeText } from "../DeText";
import { Choices, EnToggle, SpeakIcon, styles, useSay, type CardProps } from "./common";

export function ReadCard({ card, done, onAnswer }: CardProps<"read">) {
  return (
    <View style={{ gap: 18 }}>
      {card.title ? <T v="title">{card.title}</T> : null}
      <DeText style={{ fontSize: S.body, lineHeight: 26 }}>{card.text}</DeText>
      <EnToggle en={card.en} />
      {card.ask ? (
        <View style={{ gap: 12 }}>
          <DeText style={styles.q}>{card.ask.q}</DeText>
          <Choices options={card.ask.options} answer={card.ask.answer} done={done} onAnswer={onAnswer} />
        </View>
      ) : null}
    </View>
  );
}

export function PatternCard({ card, done, onAnswer }: CardProps<"pattern">) {
  const showRule = done || !card.guess;
  return (
    <View style={{ gap: 18 }}>
      <T v="label">Muster</T>
      <T v="title">{card.title}</T>
      <View style={{ gap: 8 }}>
        {card.examples.map((e, i) => <DeText key={i} style={{ fontSize: S.body, lineHeight: 25 }}>{e}</DeText>)}
      </View>
      {card.guess ? (
        <View style={{ gap: 12 }}>
          <T style={styles.q}>{card.guess.q}</T>
          <Choices options={card.guess.options} answer={card.guess.answer} done={done} onAnswer={onAnswer} />
        </View>
      ) : null}
      {showRule ? (
        <View style={{ gap: 12, padding: 14, borderRadius: R.md, backgroundColor: C.surface, borderLeftWidth: 3, borderColor: C.accent }}>
          <T>{card.rule}</T>
          {card.table ? (
            <View style={{ gap: 4 }}>
              {card.table.map((row, i) => (
                <View key={i} style={{ flexDirection: "row", gap: 12 }}>
                  {row.map((c, j) => <DeText key={j} style={{ flex: 1, fontFamily: j ? F.semibold : F.regular }}>{c}</DeText>)}
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export function WordsCard({ card }: CardProps<"words">) {
  return (
    <View style={{ gap: 18 }}>
      <T v="label">Neue Wörter</T>
      <DeText style={{ fontSize: S.body, lineHeight: 26, fontStyle: "italic" }}>{card.sentence}</DeText>
      <View style={{ gap: 14 }}>
        {card.words.map((w, i) => <WordRow key={i} {...w} />)}
      </View>
    </View>
  );
}

function WordRow({ de, en, note }: { de: string; en: string; note?: string }) {
  const { state, speak } = useSay();
  useEffect(() => { prefetch(de); }, [de]); // made while you read, so the tap plays at once
  const m = /^(der|die|das)\s+(.*)$/.exec(de);
  const pic = picFor(de);
  return (
    <Pressable onPress={() => speak(de)}
      style={{ padding: 14, borderRadius: R.md, backgroundColor: C.surface, flexDirection: "row", gap: 12, alignItems: "center",
        borderLeftWidth: 3, borderColor: m ? G[m[1] as keyof typeof G] : C.line }}>
      {pic ? <WordPic pic={pic} size={52} label={en} /> : null}
      <View style={{ flex: 1, gap: 3 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <T v="heading" style={{ flexShrink: 1, fontSize: S.body, lineHeight: 23 }}>
          {m ? <T v="heading" style={{ fontSize: S.body, lineHeight: 23 }} color={G[m[1] as keyof typeof G]}>{m[1]} </T> : null}
          {m ? m[2] : de}
        </T>
        <SpeakIcon state={state} size={18} color={C.muted} />
      </View>
      <T color={C.muted}>{en}</T>
      {note ? <T v="small">{note}</T> : null}
      </View>
    </Pressable>
  );
}

export function InfoCard({ card }: CardProps<"info">) {
  return (
    <View style={{ gap: 14 }}>
      <T v="display">{card.title}</T>
      <T style={{ fontSize: S.body, lineHeight: 25 }}>{card.body}</T>
    </View>
  );
}
