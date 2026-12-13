// Thin wrapper around the Anthropic SDK: one place for model choice, refusal fallbacks,
// structured output and spend tracking against the monthly cap.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { sql } from "./db/index.ts";

export const MODEL = "claude-opus-5-5";
// Monthly caps (USD). Total budget is $50: Claude gets the larger share, ElevenLabs the rest.
// monthly budgets in USD: Claude API $20 (kept a dollar under), ElevenLabs Creator $22
export const CAPS = { anthropic: 19, elevenlabs: 22 };
// Claude Opus 5.5 list prices per 1M tokens
const PRICE = { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 };

// Credentials resolve automatically: ANTHROPIC_API_KEY if set, otherwise the `ant auth login` profile.
const client = new Anthropic();

export class BudgetExceeded extends Error {}

export async function spentThisMonth(provider: "anthropic" | "elevenlabs") {
  const [{ s }] = await sql`SELECT coalesce(sum(cost_usd), 0)::float AS s FROM budget_ledger
    WHERE provider = ${provider} AND at >= date_trunc('month', now())`;
  return s as number;
}

export async function assertBudget(provider: "anthropic" | "elevenlabs") {
  const s = await spentThisMonth(provider);
  if (s >= CAPS[provider]) throw new BudgetExceeded(`${provider} monthly cap of $${CAPS[provider]} reached ($${s.toFixed(2)})`);
}

async function record(purpose: string, usage: Anthropic.Beta.BetaUsage) {
  const cost =
    (usage.input_tokens * PRICE.input +
      usage.output_tokens * PRICE.output +
      (usage.cache_read_input_tokens ?? 0) * PRICE.cacheRead +
      (usage.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite) /
    1e6;
  await sql`INSERT INTO budget_ledger (provider, purpose, cost_usd, meta)
    VALUES ('anthropic', ${purpose}, ${cost}, ${sql.json({ in: usage.input_tokens, out: usage.output_tokens })})`;
}

type Common = {
  purpose: string;
  system: string;
  messages: Anthropic.Beta.BetaMessageParam[];
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
};

const base = (o: Common) => ({
  model: MODEL,
  max_tokens: o.maxTokens ?? 16000,
  // stable system prompt first, cached; per-request content goes in messages
  system: [{ type: "text" as const, text: o.system, cache_control: { type: "ephemeral" as const } }],
  messages: o.messages,
  output_config: { effort: o.effort ?? "medium" },
  // on a safety decline, the API reruns the request on a fallback model it picks by refusal category
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default" as const,
});

function checkStop(r: Anthropic.Beta.BetaMessage) {
  if (r.stop_reason === "refusal") throw new Error(`Claude declined: ${r.stop_details?.explanation ?? "refusal"}`);
  if (r.stop_reason === "max_tokens") throw new Error("Claude hit max_tokens");
}

/** Plain text reply. */
export async function text(o: Common): Promise<string> {
  await assertBudget("anthropic");
  const r = await client.beta.messages.create(base(o) as any);
  await record(o.purpose, r.usage);
  checkStop(r);
  return r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
}

/** Structured output validated against a Zod schema. */
export async function json<T extends z.ZodType>(o: Common & { schema: T }): Promise<z.infer<T>> {
  await assertBudget("anthropic");
  const params = { ...base(o), output_config: { effort: o.effort ?? "medium", format: betaZodOutputFormat(o.schema) } };
  const r = await client.beta.messages.parse(params as any);
  await record(o.purpose, r.usage);
  checkStop(r);
  if (r.parsed_output == null) throw new Error("Claude returned output that did not match the schema");
  return r.parsed_output as z.infer<T>;
}

/**
 * JSON for schemas too large for structured outputs: the shape is described in the prompt,
 * the reply is validated locally, and validation errors are sent back once for a fix.
 */
export async function looseJson<T extends z.ZodType>(o: Common & { schema: T; attempts?: number }): Promise<z.infer<T>> {
  const messages = [...o.messages];
  const attempts = o.attempts ?? 2;
  for (let i = 0; i < attempts; i++) {
    const raw = await text({ ...o, messages });
    const body = raw.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1] ?? raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
    let parsed: unknown;
    let problem: string;
    try {
      parsed = JSON.parse(body);
      const r = o.schema.safeParse(parsed);
      if (r.success) return r.data;
      problem = r.error.issues.slice(0, 15).map((x) => `${x.path.join(".")}: ${x.message}`).join("\n");
    } catch (e) {
      problem = `Invalid JSON: ${String(e)}`;
    }
    messages.push({ role: "assistant", content: raw }, { role: "user", content: `That JSON doesn't match the required shape:\n${problem}\n\nReply with the corrected, complete JSON only.` });
  }
  throw new Error("Claude's JSON failed validation twice");
}
