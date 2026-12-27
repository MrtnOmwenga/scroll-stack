import { View } from "react-native";
import { Picture } from "../../components/Picture";
import type { Served } from "../../lib/types";
import type { Answer } from "./common";
import { InfoCard, PatternCard, ReadCard, WordsCard } from "./Content";
import { ClipCard } from "./Listen";
import { GapCard, MatchCard, McqCard, TilesCard, TypeCard } from "./Practice";

/** One card of any type (the component kit: each type is one layout). */
export function CardView({ card, done, onAnswer }: { card: Served; done: boolean; onAnswer: Answer }) {
  // a card's picture goes above it (word cards show theirs on the answer side instead, in WordsCard)
  if (card.image && card.type !== "words") {
    return (
      <View style={{ gap: 14 }}>
        <Picture path={card.image} alt={card.imageAlt} />
        <CardBody card={card} done={done} onAnswer={onAnswer} />
      </View>
    );
  }
  return <CardBody card={card} done={done} onAnswer={onAnswer} />;
}

function CardBody({ card, done, onAnswer }: { card: Served; done: boolean; onAnswer: Answer }) {
  const p = { done, onAnswer };
  switch (card.type) {
    case "mcq": return <McqCard card={card} {...p} />;
    case "gap": return <GapCard card={card} {...p} />;
    case "tiles": return <TilesCard card={card} {...p} />;
    case "match": return <MatchCard card={card} {...p} />;
    case "type": return <TypeCard card={card} {...p} />;
    case "clip": return <ClipCard card={card} {...p} />;
    case "read": return <ReadCard card={card} {...p} />;
    case "pattern": return <PatternCard card={card} {...p} />;
    case "words": return <WordsCard card={card} {...p} />;
    case "info": return <InfoCard card={card} {...p} />;
  }
}
