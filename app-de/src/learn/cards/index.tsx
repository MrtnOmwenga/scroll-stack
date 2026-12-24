import type { Served } from "../../lib/types";
import type { Answer } from "./common";
import { ClipCard, InfoCard, PatternCard, ReadCard, WordsCard } from "./Content";
import { GapCard, MatchCard, McqCard, TilesCard, TypeCard } from "./Practice";

/** One card of any type (the component kit: each type is one layout). */
export function CardView({ card, done, onAnswer }: { card: Served; done: boolean; onAnswer: Answer }) {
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
