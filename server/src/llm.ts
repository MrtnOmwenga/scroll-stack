// Thin wrapper around the Anthropic SDK: one place for model choice, refusal fallbacks,
// structured output and spend tracking against the monthly cap.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { sql } from "./db/index.ts";

export const MODEL = "claude-opus-5-5";
// Monthly caps in USD: Claude API $20 (kept a dollar under), ElevenLabs Creator plan $22
export const CAPS = { anthropic: 19, elevenlabs: 22 };
export const HAIKU = "claude-haiku-5-5";
// list prices per 1M tokens (Haiku: prompts up to 100K tokens)
const PRICES: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {
  [MODEL]: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  [HAIKU]: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};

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

export async function record(purpose: string, usage: Anthropic.Beta.BetaUsage | Anthropic.Usage, model = MODEL, factor = 1) {
  const PRICE = PRICES[model] ?? PRICES[MODEL];
  const cost =
    ((usage.input_tokens * PRICE.input +
      usage.output_tokens * PRICE.output +
      (usage.cache_read_input_tokens ?? 0) * PRICE.cacheRead +
      (usage.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite) /
      1e6) *
    factor;
  await sql`INSERT INTO budget_ledger (provider, purpose, cost_usd, meta)
    VALUES ('anthropic', ${purpose}, ${cost}, ${sql.json({ in: usage.input_tokens, out: usage.output_tokens, model, batch: factor < 1 })})`;
}

type Common = {
  purpose: string;
  system: string;
  messages: Anthropic.Beta.BetaMessageParam[];
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
  /** defaults to Opus; Haiku is used for short, low-stakes pieces such as review recaps */
  model?: string;
};

const base = (o: Common) => {
  const model = o.model ?? MODEL;
  return {
    model,
    max_tokens: o.maxTokens ?? 16000,
    // stable system prompt first, cached; per-request content goes in messages
    system: [{ type: "text" as const, text: o.system, cache_control: { type: "ephemeral" as const } }],
    messages: o.messages,
    output_config: { effort: o.effort ?? "medium" },
    // on a safety decline, the API reruns the request on a fallback model it picks by refusal category
    // (Haiku has no server-side fallback)
    ...(model === MODEL ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
  };
};

function checkStop(r: Anthropic.Beta.BetaMessage) {
  if (r.stop_reason === "refusal") throw new Error(`Claude declined: ${r.stop_details?.explanation ?? "refusal"}`);
  if (r.stop_reason === "max_tokens") throw new Error("Claude hit max_tokens");
}

/** Plain text reply. */
export async function text(o: Common): Promise<string> {
  await assertBudget("anthropic");
  const r = await client.beta.messages.create(base(o) as any);
  await record(o.purpose, r.usage, o.model ?? MODEL);
  checkStop(r);
  return r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
}

/** Structured output validated against a Zod schema. */
export async function json<T extends z.ZodType>(o: Common & { schema: T }): Promise<z.infer<T>> {
  await assertBudget("anthropic");
  const params = { ...base(o), output_config: { effort: o.effort ?? "medium", format: betaZodOutputFormat(o.schema) } };
  const r = await client.beta.messages.parse(params as any);
  await record(o.purpose, r.usage, o.model ?? MODEL);
  checkStop(r);
  if (r.parsed_output == null) throw new Error("Claude returned output that did not match the schema");
  return r.parsed_output as z.infer<T>;
}

/**
 * JSON for schemas too large for structured outputs: the shape is described in the prompt,
 * the reply is validated locally, and validation errors are sent back once for a fix.
 */
export async function looseJson<T extends z.ZodType>(
  o: Common & {
    schema: T; attempts?: number; /** a reply already in hand (e.g. from a batch): validated first, no new call if it passes */ prior?: string;
    /** problems the schema can't see (layout limits, word counts); a non-empty list asks for a fix, and the last try is accepted anyway */
    check?: (x: z.infer<T>) => string[];
  },
): Promise<z.infer<T>> {
  const messages = [...o.messages];
  const attempts = o.attempts ?? 2;
  for (let i = 0; i < attempts; i++) {
    const raw = i === 0 && o.prior ? o.prior : await text({ ...o, messages });
    const body = raw.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1] ?? raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
    let parsed: unknown;
    let problem: string;
    try {
      parsed = JSON.parse(body);
      const r = o.schema.safeParse(parsed);
      if (r.success) {
        const extra = o.check?.(r.data) ?? [];
        if (!extra.length || i === attempts - 1) return r.data;
        problem = extra.slice(0, 15).join("\n");
      } else problem = r.error.issues.slice(0, 15).map((x) => `${x.path.join(".")}: ${x.message}`).join("\n");
    } catch (e) {
      problem = `Invalid JSON: ${String(e)}`;
    }
    messages.push({ role: "assistant", content: raw }, { role: "user", content: `That JSON doesn't match the required shape:\n${problem}\n\nReply with the corrected, complete JSON only.` });
  }
  throw new Error("Claude's JSON failed validation twice");
}

/**
 * Many requests through the Message Batches API at half price, for work nobody is waiting on
 * (overnight scripts). Resolves when the batch ends (usually minutes, at most 24 hours).
 * Returns the text per id, or null for a request that errored, expired or was refused:
 * batches can't use server-side fallbacks, so the caller retries those in real time.
 */
export async function batchText(reqs: (Common & { id: string })[], log: (m: string) => void = console.log) {
  await assertBudget("anthropic");
  const batch = await client.messages.batches.create({
    requests: reqs.map((o) => {
      const { betas: _b, fallbacks: _f, ...params } = base(o) as ReturnType<typeof base> & { betas?: unknown; fallbacks?: unknown };
      return { custom_id: o.id, params: params as any };
    }),
  });
  log(`[batch] ${batch.id}: ${reqs.length} requests submitted`);
  let b = batch;
  while (b.processing_status !== "ended") {
    await new Promise((r) => setTimeout(r, 60_000));
    b = await client.messages.batches.retrieve(batch.id);
  }
  const byId = new Map(reqs.map((r) => [r.id, r]));
  const out = new Map<string, string | null>();
  for await (const r of await client.messages.batches.results(batch.id)) {
    const req = byId.get(r.custom_id)!;
    if (r.result.type !== "succeeded") {
      log(`[batch] ${r.custom_id}: ${r.result.type}`);
      out.set(r.custom_id, null);
      continue;
    }
    const m = r.result.message;
    await record(req.purpose, m.usage, req.model ?? MODEL, 0.5);
    if (m.stop_reason === "refusal" || m.stop_reason === "max_tokens") {
      log(`[batch] ${r.custom_id}: ${m.stop_reason}`);
      out.set(r.custom_id, null);
      continue;
    }
    out.set(r.custom_id, m.content.flatMap((c) => (c.type === "text" ? [c.text] : [])).join("\n").trim());
  }
  log(`[batch] ${batch.id} ended: ${[...out.values()].filter(Boolean).length}/${reqs.length} usable`);
  return out;
}
