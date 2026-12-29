// Fresh review cards for thin concepts. Many concepts have one or two cards in the pool (a look-up made one card), so
// reviews and practice showed the very same card again and again ("this zählt card has repeated so many times in the
// exact same form": his report, 29 Dec). When a concept he's answering has fewer than MIN answerable cards, the tutor's
// model writes 3 more in the background: new sentences, other card types. At most one top-up per concept a day.
import { z } from "zod";
import { sql } from "../db/index.ts";
import { looseJson, MODEL } from "../llm.ts";
import { Card } from "./content.ts";
import { learnerProfile } from "./tutor.ts";

const MIN = 4;
const tried = new Map<string, number>(); // concept → last top-up (ms)
const running = new Set<string>();

export function topUp(concept: string | null | undefined) {
  if (!concept || concept === "chat" || running.has(concept)) return;
  if (Date.now() - (tried.get(concept) ?? 0) < 24 * 3600_000) return;
  running.add(concept);
  fill(concept).catch((e) => console.warn("de pool top-up failed", concept, String(e))).finally(() => running.delete(concept));
}

async function fill(concept: string) {
  const rows = await sql`SELECT card FROM de_review_pool WHERE concept = ${concept}`;
  const cards = rows.map((r) => r.card as Record<string, unknown>);
  const answerable = cards.filter((c) => !["words", "info", "pattern"].includes(String(c.type)));
  tried.set(concept, Date.now());
  if (answerable.length >= MIN || !cards.length) return; // enough, or nothing to go on
  const seen = cards.map((c) => JSON.stringify(c)).join("\n");
  const stamp = Date.now();
  const out = await looseJson({
    purpose: "de-pool-topup",
    model: MODEL,
    effort: "low",
    maxTokens: 2500,
    system: `You write review cards for one learner of German.\n${learnerProfile()}`,
    schema: z.object({ cards: z.array(Card).min(2).max(4) }),
    messages: [{ role: "user", content: `The concept "${concept}" has these review cards:\n${seen}\n
Write 3 NEW cards that practise the same thing in different ways: new sentences (not the ones above), and other card
types than the ones above where possible (e.g. a gap card, a short translation, a multiple choice the other way
round). Strictly in scope; set them in his life (Jesse at the gym, Nairobi, his brother) when it fits.
Every card: unique id "${concept.replace(/[^A-Za-z0-9]/g, "")}-${stamp}-1" etc., "concept": "${concept}", a one-line "explain".
gap: {"id","type":"gap","text":"… ___ …","hint":"base word or English","answer":["…"],"concept","explain"}
mcq: {"id","type":"mcq","q":"…","options":["…","…","…"],"answer":0,"concept","explain"}
type: {"id","type":"type","prompt":"Translate: …","answer":["model answer", "other correct versions"],"concept","explain"}
Reply as JSON: {"cards": [...]}` }],
  });
  for (const c of out.cards)
    await sql`INSERT INTO de_review_pool (id, concept, card, source) VALUES (${c.id}, ${concept}, ${sql.json({ ...c, concept } as never)}, 'topup')
      ON CONFLICT (id) DO NOTHING`;
  console.log(`de pool: +${out.cards.length} cards for ${concept}`);
}
