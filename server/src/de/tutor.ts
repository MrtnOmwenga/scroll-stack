// The tutor chat. Since 27 Dec (his request) everything goes into ONE continuous thread, "main" (de_threads.concept =
// 'main'), like the laptop sessions: lesson steps, questions, notes sent with answers. The app sends a short "session"
// context with each message (the exercise on screen, his answers and how they were marked), and the tutor speaks as
// the persona in DE_DATA/tutor/persona.md. Older card threads ("? Frag" before 27 Dec) stay in the DB.
// The phone waits for the reply (a few seconds), so there's no background job or push for it.
//
// What the tutor sees: the card (what was asked and the answer), the concept, your last answers on that concept,
// your open mistakes on it, the thread so far (last 6 turns), and DE_DATA/tutor/learner.md: who you are, what's been
// taught (scope) and your recurring mistakes, written and kept current by Claude on the laptop.
//
// Chips (quick actions) instead of typing:
//   anders   explain it another way          warum   why is it like this
//   schwer   break it into smaller steps     mehr    5 more practice cards on this concept, right now
//   laptop   save the question for the next laptop session (no AI call; it goes into the daily report)
//   hae      "Hä?": one tap on a card that lost me. Counts as a mistake on the card (so its concept comes back in a
//            new sentence) and gets a short re-explanation, without having to say what was unclear.
// "mehr" writes new cards into the review pool too, so they come back in later reviews.
//
// Teaching rules (the same as the laptop sessions): short, examples first, English explanations with German
// examples; stay in scope: for anything not taught yet, a simpler version with what's known plus at most a one-line
// preview marked "preview, don't learn yet".
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { sql } from "../db/index.ts";
import { looseJson, MODEL, text } from "../llm.ts";
import { Card, content, DE_DATA } from "./content.ts";
import { mistake } from "./srs.ts";

export type Chip = "anders" | "warum" | "schwer" | "mehr" | "laptop" | "hae";

/** DE_DATA/tutor/learner.md: who he is, what has been taught (scope), recurring mistakes. */
export const learnerProfile = () => {
  const f = join(DE_DATA, "tutor", "learner.md");
  return existsSync(f) ? readFileSync(f, "utf8") : "An A2 German learner (Motive A2), first foreign language.";
};

const persona = () => {
  const f = join(DE_DATA, "tutor", "persona.md");
  return existsSync(f) ? readFileSync(f, "utf8") : "";
};

const SYSTEM = () => `You are the tutor inside a personal German-learning app: one continuous chat in which you guide the
learner through his course book, exercise by exercise, and answer his questions and notes along the way. The app drops
the exercise cards into the chat and marks them; you write the conversation around them.

${persona()}

About the learner and what has been taught:
${learnerProfile()}

How to reply:
- Answer the actual question in the first sentence. Then at most what makes it click: 2-3 short German examples.
- Explain in English; German examples in *italics*. Use the learner's own words where possible.
- Short: 30-100 words unless they ask for more. No headings. A short list is fine when comparing forms.
- Stay in scope: if the answer needs grammar not taught yet, give a simpler correct version using only what's known,
  then at most one line starting with "📌 Preview, don't learn yet:".
- Nouns always with der/die/das and plural; new verbs flagged (regular, or the irregular forms with ⚠️).
- Correct any German mistake in their question briefly at the end ("Small fix: …").
- Warm and encouraging, never condescending. No guilt, no "you should have known".`;

const CHIP_TEXT: Record<Exclude<Chip, "laptop" | "mehr">, string> = {
  anders: "Explain this another way, with a different example or comparison.",
  warum: "Why is it like this? Give the reason or the pattern behind it.",
  schwer: "This is too hard for me. Break it into small steps, one at a time, starting from what I already know.",
  hae: "Hä? I didn't get this card. Re-explain it another, simpler way: at most 60 words, one short example.",
};

/** What a card asks and its answer, as one line each (for the mistake log). */
function cardLines(c: Card): { prompt: string; correct: string } {
  switch (c.type) {
    case "mcq": return { prompt: c.q, correct: c.options[c.answer] ?? "" };
    case "gap": return { prompt: c.text, correct: c.answer[0] };
    case "tiles": return { prompt: c.prompt, correct: c.answer[0].join(" ") };
    case "type": return { prompt: c.prompt, correct: c.answer[0] };
    case "match": return { prompt: c.prompt, correct: c.pairs.map((p) => p.join(" = ")).join(", ") };
    case "pattern": return { prompt: c.title, correct: c.rule };
    case "clip": case "read": return { prompt: c.text.slice(0, 200), correct: c.ask ? c.ask.options[c.ask.answer] ?? "" : "" };
    case "words": return { prompt: c.sentence, correct: c.words.map((w) => `${w.de} = ${w.en}`).join(", ") };
    case "info": return { prompt: c.title, correct: c.body.slice(0, 200) };
  }
}

async function cardContext(cardId: string | null) {
  if (!cardId) return { card: null as Card | null, concept: null as string | null };
  const c = content();
  for (const { round } of c.byRound.values()) {
    const card = round.cards.find((x) => x.id === cardId);
    if (card) return { card, concept: card.concept ?? null };
  }
  const [p] = await sql`SELECT card, concept FROM de_review_pool WHERE id = ${cardId}`;
  return p ? { card: p.card as Card, concept: p.concept as string } : { card: null, concept: null };
}

async function history(concept: string | null) {
  if (!concept) return "";
  const [answers, mistakes] = await Promise.all([
    sql`SELECT correct, given FROM de_answers WHERE concept = ${concept} ORDER BY id DESC LIMIT 10`,
    sql`SELECT prompt, given, correct FROM de_mistakes WHERE concept = ${concept} AND NOT resolved ORDER BY id DESC LIMIT 5`,
  ]);
  const a = answers.length ? `Last answers on this concept: ${answers.filter((x) => x.correct).length}/${answers.length} right.` : "";
  const m = mistakes.length ? `Open mistakes on it:\n${mistakes.map((x) => `- "${x.prompt}": wrote "${x.given ?? ""}", correct "${x.correct}"`).join("\n")}` : "";
  return [a, m].filter(Boolean).join("\n");
}

export async function thread(id: number) {
  return sql`SELECT id, author, body, for_laptop, created_at FROM de_messages WHERE thread_id = ${id} ORDER BY id`;
}

/** The one continuous thread (made on first use). */
export async function mainThread(): Promise<number> {
  const [t] = await sql`SELECT id FROM de_threads WHERE concept = 'main' AND card_id IS NULL ORDER BY id LIMIT 1`;
  if (t) return t.id as number;
  const [n] = await sql`INSERT INTO de_threads (card_id, concept) VALUES (NULL, 'main') RETURNING id`;
  return n.id as number;
}

/** The main thread's last messages, oldest first (the chat shows them above today's session). */
export async function mainMessages(limit = 40) {
  const id = await mainThread();
  const rows = await sql`SELECT id, author, body, for_laptop, created_at FROM de_messages WHERE thread_id = ${id} ORDER BY id DESC LIMIT ${limit}`;
  return { threadId: id, messages: rows.reverse() };
}

export async function threads() {
  return sql`SELECT t.id, t.card_id, t.concept, t.created_at,
      (SELECT body FROM de_messages m WHERE m.thread_id = t.id ORDER BY id DESC LIMIT 1) AS last,
      (SELECT max(created_at) FROM de_messages m WHERE m.thread_id = t.id) AS last_at
    FROM de_threads t ORDER BY last_at DESC NULLS LAST LIMIT 100`;
}

// Practice in the chat as real cards (his idea, 28 Dec: "this was an opportunity to have the AI create its own question
// cards"): the tutor ends a reply with a ```übung block; it's cut out here and sent to the phone as gap/type cards,
// which the app drops into the chat as an exercise (checked like the lesson's). Only for the lesson chat (`cards`).
const PRACTICE = `

Practice items: when you want him to practise (fill in, translate, answer), never write them as a numbered list in the
text. Write the reply text (explanation, then one line like "Your turn:"), and at the very end a block the app turns
into answer cards (2-5 items, strictly in scope):
\`\`\`übung
[{"type":"gap","text":"Heute Abend gehe ich ___ Jesse.","hint":"zu/bei","answer":["zu"],"explain":"movement towards a person: zu"},
 {"type":"type","prompt":"Translate: I am at the doctor's.","answer":["Ich bin beim Arzt."],"explain":"being at a place: bei (bei + dem = beim)"}]
\`\`\`
gap: one ___ per text, every acceptable answer in "answer". type: a short sentence, model answers in "answer".
Only add the block when practice really helps; most replies don't need one.`;

const ChatCard = z.discriminatedUnion("type", [
  z.object({ type: z.literal("gap"), text: z.string().includes("___"), hint: z.string().optional(), answer: z.array(z.string()).min(1), explain: z.string().optional() }),
  z.object({ type: z.literal("type"), prompt: z.string(), answer: z.array(z.string()).min(1), explain: z.string().optional() }),
]);

/** The reply without its ```übung block, and the block's cards (none if it's missing or broken). */
function practiceCards(reply: string): { reply: string; cards: Card[] } {
  const m = /```(?:übung|uebung|json)?\s*(\[[\s\S]*?\])\s*```\s*$/.exec(reply.trim());
  if (!m) return { reply, cards: [] };
  const text = reply.trim().slice(0, m.index).trim();
  try {
    const parsed = z.array(ChatCard).min(1).max(6).parse(JSON.parse(m[1]));
    const stamp = Date.now();
    const cards = parsed.map((c, i) => ({ ...c, id: `chat-${stamp}-${i}`, concept: "chat" })) as Card[];
    return { reply: text, cards };
  } catch {
    return { reply: text, cards: [] };
  }
}

/** Ask the tutor. Returns the thread id, the tutor's reply and, for "mehr", the new practice cards. */
export async function ask(o: { threadId?: number; main?: boolean; cardId?: string | null; body?: string; chip?: Chip; clientId?: string;
  context?: string; cards?: boolean }) {
  if (o.clientId) {
    const [dup] = await sql`SELECT thread_id FROM de_messages WHERE client_id = ${o.clientId}`;
    if (dup) {
      const msgs = await thread(dup.thread_id);
      return { threadId: dup.thread_id as number, reply: msgs.at(-1)?.body as string, cards: [] as Card[] };
    }
  }
  const ctx = await cardContext(o.cardId ?? null);
  let threadId = o.main ? await mainThread() : o.threadId;
  if (!threadId) {
    const [t] = await sql`INSERT INTO de_threads (card_id, concept) VALUES (${o.cardId ?? null}, ${ctx.concept}) RETURNING id`;
    threadId = t.id as number;
  }
  // a "laptop" chip without a typed question keeps the card's id and concept, so the laptop session knows what it was about
  const laptopNote = `Für den Laptop: card ${ctx.card?.id ?? "(none)"}${ctx.concept ? ` (${ctx.concept})` : ""}`;
  const mine = o.body?.trim() || (o.chip === "laptop" ? laptopNote : o.chip ? CHIP_TEXT[o.chip as keyof typeof CHIP_TEXT] ?? "Mehr Übungen, bitte." : "");
  if (!mine) throw new Error("empty question");
  await sql`INSERT INTO de_messages (thread_id, author, body, for_laptop, client_id)
    VALUES (${threadId}, 'me', ${mine}, ${o.chip === "laptop"}, ${o.clientId ?? null})`;

  if (o.chip === "hae" && ctx.card)
    await mistake({ cardId: ctx.card.id, concept: ctx.concept ?? undefined, ...cardLines(ctx.card), given: "(Hä? not understood)" });

  if (o.chip === "laptop") {
    const reply = "Gespeichert ✓ Das besprechen wir in der nächsten Laptop-Session.";
    await sql`INSERT INTO de_messages (thread_id, author, body) VALUES (${threadId}, 'tutor', ${reply})`;
    return { threadId, reply, cards: [] as Card[] };
  }

  const turns = (await thread(threadId)).slice(o.main ? -12 : -6).map((m) => `${m.author === "me" ? "Learner" : "Tutor"}: ${m.body}`).join("\n");
  const context = [
    o.context ? `What's on his screen right now (from the app):\n${o.context}` : "",
    ctx.card ? `The card: ${JSON.stringify(ctx.card)}` : "No card: a general question.",
    ctx.concept ? `Concept: ${ctx.concept}` : "",
    await history(ctx.concept),
    `Conversation so far:\n${turns}`,
  ].filter(Boolean).join("\n\n");

  let cards: Card[] = [];
  let reply: string;
  if (o.chip === "mehr") {
    // sentences already in the pool for this concept: the new cards must not repeat them
    const taken = ctx.concept
      ? (await sql`SELECT card FROM de_review_pool WHERE concept = ${ctx.concept} ORDER BY created_at DESC LIMIT 40`)
          .map((r) => { const c = r.card as Record<string, unknown>; return String(c.text ?? c.q ?? c.prompt ?? ""); })
          .filter(Boolean)
      : [];
    const out = await looseJson({
      purpose: "de-tutor-more",
      model: MODEL,
      effort: "low",
      maxTokens: 3000,
      system: SYSTEM(),
      schema: z.object({ intro: z.string(), cards: z.array(Card).min(3).max(6) }),
      messages: [{ role: "user", content: `${context}\n\nWrite 5 new practice cards on this concept, easy to harder, all
new sentences (never the card above), strictly in scope. Use card types gap, mcq, tiles or type.
${taken.length ? `Don't reuse these existing sentences or their main nouns:\n${taken.map((t) => `- ${t}`).join("\n")}\n` : ""} Every card needs a
unique id (prefix "more-${Date.now()}-"), "concept": "${ctx.concept ?? "general"}", and a one-line "explain".
gap: {"id","type":"gap","text":"… ___ …","hint":"base word","answer":["…"],"concept","explain"}
mcq: {"id","type":"mcq","q":"…","options":["…","…","…"],"answer":0,"concept","explain"}
tiles: {"id","type":"tiles","prompt":"English sentence","tiles":["words","to","order"],"answer":[["the","right","order"]],"concept","explain"}
type: {"id","type":"type","prompt":"Translate: …","answer":["model answer"],"concept","explain"}
Reply as JSON: {"intro": "one short encouraging line in German", "cards": [...]}` }],
    });
    cards = out.cards;
    reply = out.intro;
    if (ctx.concept)
      for (const c of cards)
        await sql`INSERT INTO de_review_pool (id, concept, card, source) VALUES (${c.id}, ${ctx.concept}, ${sql.json(c as never)}, 'tutor')
          ON CONFLICT (id) DO NOTHING`;
  } else {
    reply = await text({ purpose: "de-tutor", model: MODEL, effort: "low", maxTokens: 1600, system: SYSTEM() + (o.cards ? PRACTICE : ""),
      messages: [{ role: "user", content: context }] });
    if (o.cards) ({ reply, cards } = practiceCards(reply));
  }
  // the history keeps the practice items in words, so the tutor knows later what he was asked
  const stored = o.cards && cards.length && o.chip !== "mehr"
    ? `${reply}\n\n(Practice cards: ${cards.map((c, i) => `${i + 1}. ${c.type === "gap" ? c.text : c.type === "type" ? c.prompt : ""}`).join(" ")})`
    : reply;
  await sql`INSERT INTO de_messages (thread_id, author, body) VALUES (${threadId}, 'tutor', ${stored})`;
  return { threadId, reply, cards };
}
