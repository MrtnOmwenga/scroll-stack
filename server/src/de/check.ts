// Checks a free-typed answer (type cards: translations, short answers) with Haiku. Closed cards never come here;
// the phone checks those itself. Exact matches with a model answer (after normalising) are accepted without a call.
// Rules given to the model: accept any correct German that answers the prompt, not just the model answer; ignore
// capitalisation slips at the start, missing final punctuation and ae/oe/ue/ss for umlauts, but point them out;
// mark wrong for grammar or meaning errors. Feedback is short, in English, with the corrected sentence in German.
import { z } from "zod";
import { HAIKU, json, MODEL } from "../llm.ts";

// The phone runs the same check itself when the PC is off (app-de/src/lib/claude.ts): it gets SYSTEM, the JSON schema,
// the models and checkMessage's format through the offline bundle (bundle.ts), so this file stays the one source.

export const normalise = (s: string) =>
  s.toLowerCase().replace(/ae/g, "ä").replace(/oe/g, "ö").replace(/ue/g, "ü").replace(/ss/g, "ß")
    .replace(/[.,!?;:"'„“]/g, "").replace(/\s+/g, " ").trim();

const Verdict = z.object({
  correct: z.boolean(),
  corrected: z.string().describe("the learner's answer with every error fixed (or unchanged if right)"),
  feedback: z.string().describe("one or two short sentences in English: what was wrong and the rule; empty if perfect"),
  hint: z.string().describe("if wrong: ONE short nudge in English for a second try that names the grammar area or asks a question (\"Which case does für take?\", \"Check the verb's position.\", \"What gender is Kleid?\"), never the corrected word or form; empty if right"),
  words: z.array(z.object({
    en: z.string().describe("the English placeholder, without the brackets"),
    de: z.string().describe("the German word as a dictionary entry: nouns with der/die/das"),
    note: z.string().describe("nouns: the plural (pl. die …); verbs: regular, or the irregular forms; else short usage"),
  })).describe("one per <placeholder> in the learner's text, in order; empty if there are none"),
});
export type Verdict = z.infer<typeof Verdict>;

export const SYSTEM = `You check one answer from an A2 German learner (first foreign language, Kenyan, learning with Motive A2).
Accept any correct German that does what the prompt asks, not only the model answer.
Ignore: a missing final full stop, ae/oe/ue/ss written for ä/ö/ü/ß (mention the correct spelling in "corrected").
Count as wrong: wrong word order, wrong case or ending, wrong verb form, wrong or missing word, wrong meaning.
A wrong capital letter on a noun or a capital after a comma: still correct, but mention it briefly.
Writing more than asked (extra sentences, more detail) is never a fault: don't mention the length. Judge every
sentence's German; the answer is correct if it does the task and all of it is correct.
Words in <angle brackets> are English placeholders for words the learner doesn't know yet (on purpose): never count
them as errors. In "corrected", keep the learner's own sentence and replace each placeholder with the German for THAT
English word, and fix the words around it to fit its gender and case (dein → deinen/deine): never with a word
from the model answer. In the feedback, list
each as "<english> = German" (nouns with der/die/das). Judge only the German around them. When there are no
placeholders, don't mention placeholders at all.
"corrected" is always the learner's own text with fixes, never the model answer when the learner wrote something else.
Feedback: at most two short sentences, plain English, the one-line rule, in the voice of his tutor (the same one he
chats with in the app; he noticed the marking sounded different, 29 Dec): warm, smart, a little funny when it fits.
Talk to him as "you". Only for ONE small slip (an ending, a letter, an umlaut) start with "So close:" or similar;
for a real error start straight with the fix. If he got the hard part right, say so in a few words ("word order
spot on, just the ending"). Often end with a tiny German example from his life in *italics* (*Jesse arbeitet mehr
als ich.* 😄): Jesse at the gym, Nairobi traffic, his brother. Never at his expense. No gushing, at most one emoji,
no "Great job!", and never open with "Wrong" or "Incorrect" (name the fix instead). Never explain a spelling rule you aren't sure of. Never mention grammar the learner hasn't met
if the scope says so; give a simpler correct version instead.`;

/** JSON schema of the verdict, for callers without zod (the phone's direct call). */
export const VERDICT_SCHEMA = (() => {
  const { $schema: _s, ...rest } = z.toJSONSchema(Verdict) as Record<string, unknown>;
  return rest;
})();

/** Placeholders mean fitting a new noun's gender and case into his sentence (deinen Bohrer): Haiku got the endings
 *  wrong in tests, so those answers go to the tutor's model. */
export const checkModel = (given: string) => (/<[^>]+>/.test(given) ? MODEL : HAIKU);

/** The user message of a check (the phone builds the same text; keep app-de/src/lib/claude.ts in step). */
export const checkMessage = (o: { prompt: string; answer: string[]; given: string; scope?: string }) =>
  `Prompt: ${o.prompt}\nModel answer(s): ${o.answer.join(" / ")}\n${o.scope ? `Scope: ${o.scope}\n` : ""}Learner wrote: ${o.given}`;

export async function check(o: { prompt: string; answer: string[]; given: string; scope?: string }): Promise<Verdict> {
  const g = normalise(o.given);
  if (o.answer.some((a) => normalise(a) === g)) return { correct: true, corrected: o.given, feedback: "", hint: "", words: [] };
  return json({
    purpose: "de-check",
    model: checkModel(o.given),
    effort: "low",
    // room for a corrected paragraph (writing tasks, or more sentences than asked): 400 cut off a 4-sentence answer
    maxTokens: 2000,
    system: SYSTEM,
    schema: Verdict,
    messages: [{ role: "user", content: checkMessage(o) }],
  });
}
