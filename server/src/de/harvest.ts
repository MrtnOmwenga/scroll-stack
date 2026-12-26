// Reviews from what he looks up and asks (his request, 26 Dec): words he tapped (with the sentence), texts he had
// translated, and his questions to the tutor (Frag threads, questions in the translate drawer) are a sign of what isn't
// solid yet. Every few hours (and after a round), whatever is new goes to the tutor in one batch, which decides how to
// turn it into review cards: which card types, which items belong together, what to skip (his wish: "let the AI
// decide", no fixed recipe). The cards go into the review pool under an existing concept when one fits (that concept
// then comes back sooner), or under a new one (W.<word>, Q.<topic>), which is scheduled like any taught concept.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { sql } from "../db/index.ts";
import { looseJson, MODEL } from "../llm.ts";
import { Card, content, DE_DATA } from "./content.ts";
import { introduce } from "./srs.ts";
import { keyOf, words } from "./words.ts";

const EVERY_MS = 3 * 3600_000;
let running = false;
let lastRun = 0;

const learner = () => {
  const f = join(DE_DATA, "tutor", "learner.md");
  return existsSync(f) ? readFileSync(f, "utf8") : "";
};

/** Run when there's something new and the last run was a while ago (force: now). Never throws. */
export async function harvest(force = false) {
  if (running || (!force && Date.now() - lastRun < EVERY_MS)) return { cards: 0 };
  running = true;
  lastRun = Date.now();
  try {
    return await run();
  } catch (e) {
    console.warn("de harvest failed", String(e));
    return { cards: 0 };
  } finally {
    running = false;
  }
}

async function run() {
  const [lookups, translations, msgs] = await Promise.all([
    sql`SELECT id, word, sentence FROM de_lookups WHERE harvested_at IS NULL ORDER BY id LIMIT 60`,
    sql`SELECT id, text, en FROM de_translations WHERE harvested_at IS NULL ORDER BY id LIMIT 20`,
    // whole threads with a new question of his, once the talk has been quiet for 15 minutes
    sql`SELECT m.thread_id, t.card_id, t.concept FROM de_messages m JOIN de_threads t ON t.id = m.thread_id
      WHERE m.harvested_at IS NULL AND m.author = 'me' AND NOT m.for_laptop
      GROUP BY m.thread_id, t.card_id, t.concept HAVING max(m.created_at) < now() - interval '15 minutes' LIMIT 10`,
  ]);
  if (!lookups.length && !translations.length && !msgs.length) return { cards: 0 };

  const list = words();
  const known = (w: string) => list.find((x) => x.key === keyOf(w));
  const threads = [];
  for (const t of msgs) {
    const turns = await sql`SELECT author, body FROM de_messages WHERE thread_id = ${t.thread_id} ORDER BY id`;
    threads.push({ id: t.thread_id as number, concept: t.concept as string | null, card: t.card_id as string | null,
      talk: turns.map((m) => `${m.author === "me" ? "Learner" : "Tutor"}: ${m.body}`).join("\n").slice(0, 3000) });
  }
  const concepts = (await sql`SELECT substr(key, 9) AS c FROM de_schedule WHERE key LIKE 'concept:%'`).map((r) => r.c as string);
  const taken = (await sql`SELECT card FROM de_review_pool ORDER BY created_at DESC LIMIT 60`)
    .map((r) => { const c = r.card as Record<string, unknown>; return String(c.text ?? c.q ?? c.prompt ?? ""); }).filter(Boolean);

  const items = [
    lookups.length ? `Words he tapped to see their meaning (word · the sentence it was in · the word list's entry if any):\n${lookups
      .map((l) => { const k = known(l.word); return `- ${l.word} · ${l.sentence ?? "(no sentence)"} · ${k ? `${k.de} = ${k.en}` : "not in his list"}`; })
      .join("\n")}` : "",
    translations.length ? `Texts he selected and had translated (German → English):\n${translations
      .map((t) => `- ${t.text} → ${t.en}`).join("\n")}` : "",
    threads.length ? `His conversations with the tutor (each about a card or concept, if given):\n${threads
      .map((t) => `[thread ${t.id}${t.concept ? `, concept ${t.concept}` : ""}${t.card ? `, card ${t.card}` : ""}]\n${t.talk}`).join("\n\n")}` : "",
  ].filter(Boolean).join("\n\n");

  const stamp = Date.now();
  const out = await looseJson({
    purpose: "de-harvest",
    model: MODEL,
    effort: "low",
    maxTokens: 6000,
    system: `You write review cards for a personal German-learning app. The learner:\n${learner()}`,
    schema: z.object({ cards: z.array(z.object({ concept: z.string(), card: Card })).max(25), note: z.string().optional() }),
    messages: [{ role: "user", content: `Below is what the learner looked up, had translated, or asked about since the last time.
Each is a sign that something isn't solid yet. Decide how to bring it back in his reviews so it sticks: which card
types fit (gap, type, mcq, tiles, match, read with a question, words), which items belong together in one card, and
what isn't worth a card (a one-off proper name, an app question, something already obvious). Prefer typed answers
(gap, type); multiple choice only for meaning checks. Use the sentence he met a word in when it helps, or a new short
sentence; strictly within his scope (taught grammar; a looked-up word itself is fine). Every card: a unique "id"
starting "h-${stamp}-", a one-line "explain", and for gap cards a "hint".

Concept: put each card under one of his existing concepts when it practises that concept
(${concepts.join(", ") || "none yet"}), else a new one: "W.<word>" for a word (dictionary form, lower case, e.g.
W.verdienen) or "Q.<short-topic>" for a question's topic (e.g. Q.zum-glueck). Several cards may share a concept.

Don't repeat these existing review sentences:\n${taken.slice(0, 40).map((t) => `- ${t}`).join("\n")}

${items}

Reply as JSON: {"cards": [{"concept": "...", "card": {...}}], "note": "one line: what you did and why"}
Card shapes: gap {"id","type":"gap","text":"… ___ …","hint","answer":["…"],"explain"} · type {"id","type":"type",
"prompt","answer":["…"],"explain"} · mcq {"id","type":"mcq","q","options":[…],"answer":0,"explain"} · tiles {"id",
"type":"tiles","prompt","tiles":[…],"answer":[[…]],"explain"} · match {"id","type":"match","prompt","pairs":[["de","en"],…],"explain"}
· words {"id","type":"words","sentence","words":[{"de","en","note"}]}` }],
  });

  const ids = new Set(content().byRound.size ? [...content().byRound.values()].flatMap((x) => x.round.cards.map((c) => c.id)) : []);
  let n = 0;
  const touched = new Set<string>();
  for (const { concept, card } of out.cards) {
    if (ids.has(card.id)) continue;
    const c = concept.trim();
    await sql`INSERT INTO de_review_pool (id, concept, card, source) VALUES (${card.id}, ${c}, ${sql.json({ ...card, concept: c } as never)}, 'harvest')
      ON CONFLICT (id) DO NOTHING`;
    touched.add(c);
    n++;
  }
  for (const c of touched) {
    // new concept: scheduled for tomorrow; an existing one comes back within a day (sooner if already due)
    await introduce(c);
    await sql`UPDATE de_schedule SET due_at = least(due_at, now() + interval '1 day') WHERE key = ${"concept:" + c}`;
  }
  const lk = lookups.map((l) => l.id as number);
  const tr = translations.map((t) => t.id as number);
  const th = threads.map((t) => t.id);
  if (lk.length) await sql`UPDATE de_lookups SET harvested_at = now() WHERE id IN ${sql(lk)}`;
  if (tr.length) await sql`UPDATE de_translations SET harvested_at = now() WHERE id IN ${sql(tr)}`;
  if (th.length) await sql`UPDATE de_messages SET harvested_at = now() WHERE thread_id IN ${sql(th)} AND harvested_at IS NULL`;
  await sql`INSERT INTO de_settings (key, value) VALUES ('last_harvest', ${sql.json({ at: new Date().toISOString(), cards: n, note: out.note ?? "" })})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
  return { cards: n, note: out.note };
}
