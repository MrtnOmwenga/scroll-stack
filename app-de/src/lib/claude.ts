// Checking a typed answer with Claude straight from the phone, for when the PC is off but the phone has internet.
// Same prompt, schema and models as the PC's checker (server/src/de/check.ts), which come in the offline bundle, so
// there is one source of truth; only the user message's format is repeated here (keep it in step with checkMessage).
// No imports on purpose: plain fetch, so it can also be tried from node.
export type CheckConfig = { system: string; schema: object; haiku: string; model: string; effort: "low" | "medium" | "high";
  maxTokens: number; allowed: boolean };
export type CheckInput = { prompt: string; answer: string[]; given: string; scope?: string };
export type NewWord = { en: string; de: string; note?: string };
export type DirectVerdict = { correct: boolean; corrected: string; feedback: string; words?: NewWord[] };
export type Usage = { input_tokens: number; output_tokens: number };

export const checkMessage = (o: CheckInput) =>
  `Prompt: ${o.prompt}\nModel answer(s): ${o.answer.join(" / ")}\n${o.scope ? `Scope: ${o.scope}\n` : ""}Learner wrote: ${o.given}`;

/** Answers with <English> placeholders go to the tutor's model, the rest to Haiku (as on the PC). */
export const checkModel = (cfg: CheckConfig, given: string) => (/<[^>]+>/.test(given) ? cfg.model : cfg.haiku);

/** The verdict from the model's text: plain JSON, or JSON inside other text or a code fence. Null if unusable. */
export function parseVerdict(text: string): DirectVerdict | null {
  const tries = [text, text.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1] ?? "", text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)];
  for (const t of tries) {
    try {
      const v = JSON.parse(t) as Partial<DirectVerdict>;
      if (v && typeof v.correct === "boolean")
        return { correct: v.correct, corrected: typeof v.corrected === "string" ? v.corrected : "", feedback: typeof v.feedback === "string" ? v.feedback : "",
          words: Array.isArray(v.words) ? v.words.filter((w) => w && typeof w.en === "string" && typeof w.de === "string") : [] };
    } catch {}
  }
  return null;
}

/** One check through the Messages API. Throws on no internet, an API error, a refusal or an unreadable reply. */
export async function claudeCheck(key: string, cfg: CheckConfig, o: CheckInput, ms = 30_000): Promise<{ verdict: DirectVerdict; model: string; usage: Usage }> {
  const model = checkModel(cfg, o.given);
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: ctl.signal,
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model,
        max_tokens: cfg.maxTokens,
        system: cfg.system,
        messages: [{ role: "user", content: checkMessage(o) }],
        output_config: { effort: cfg.effort, format: { type: "json_schema", schema: cfg.schema } },
      }),
    });
    const j = (await r.json().catch(() => null)) as { stop_reason?: string; content?: { type: string; text?: string }[]; usage?: Usage; error?: { message?: string } } | null;
    if (!r.ok || !j) throw new Error(`claude ${r.status}: ${j?.error?.message ?? "no reply"}`);
    if (j.stop_reason === "refusal" || j.stop_reason === "max_tokens") throw new Error(`claude stopped: ${j.stop_reason}`);
    const text = (j.content ?? []).flatMap((b) => (b.type === "text" && b.text ? [b.text] : [])).join("\n");
    const verdict = parseVerdict(text);
    if (!verdict) throw new Error("claude: unreadable verdict");
    return { verdict, model, usage: { input_tokens: j.usage?.input_tokens ?? 0, output_tokens: j.usage?.output_tokens ?? 0 } };
  } finally {
    clearTimeout(t);
  }
}
