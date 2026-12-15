// Decision 001: replays my real follow-up comments with history windows of 2, 4, 6 turns and the whole thread,
// and has Opus judge the four replies blind. Usage: node scripts/experiments/context-window.ts out.json
import { writeFileSync } from "node:fs";
import { z } from "zod";
import { sql } from "../../server/src/db/index.ts";
import { json } from "../../server/src/llm.ts";
import { LEARNER } from "../../server/src/learner.ts";
const IDS = [16, 18, 20, 22, 24, 31, 33, 41, 43, 46];
const WINDOWS: (number | "all")[] = [2, 4, 6, "all"];
const SYSTEM = `You play an AI "creator" persona replying in the comment section of a short educational video in a personal app that teaches computer science.
The viewer: ${LEARNER}
Answer the actual question directly, 25-90 words, plain text, in the persona's voice. Give the complete answer.`;
const out: any[] = [];
for (const id of IDS) {
  const chain = await sql`WITH RECURSIVE up AS (SELECT id, parent_id, author, body, video_id, 0 AS d FROM comments WHERE id = ${id}
    UNION ALL SELECT c.id, c.parent_id, c.author, c.body, c.video_id, up.d + 1 FROM comments c JOIN up ON c.id = up.parent_id) SELECT * FROM up ORDER BY d DESC`;
  const me = chain[chain.length - 1];
  const before = chain.slice(0, -1);
  const [v] = await sql`SELECT v.title, v.script, p.name, p.data FROM videos v JOIN personas p ON p.id = v.persona_id WHERE v.id = ${me.video_id}`;
  const s = v.script;
  const narration = Array.isArray(s.scenes) ? s.scenes.map((x: any) => x.narration).join(" ") : [s.body, s.ask].join(" ");
  const replies: Record<string, string> = {};
  for (const w of WINDOWS) {
    const hist = w === "all" ? before : before.slice(-w);
    const r = await json({ purpose: "experiment:window", system: SYSTEM, schema: z.object({ reply: z.string() }), effort: "low", maxTokens: 3000,
      messages: [{ role: "user", content: `You are ${v.name}. ${String(v.data.personality ?? "").trim()}
Video: "${v.title}". What it said: ${narration}
Thread so far (oldest first):
${hist.map((t: any) => `${t.author === "me" ? "Viewer" : t.author}: ${t.body}`).join("\n") || "(nothing)"}
The viewer's new comment: "${me.body}"
Write your reply.` }] });
    replies[String(w)] = r.reply;
  }
  // blind: shuffled labels
  const keys = Object.keys(replies).sort(() => Math.random() - 0.5);
  const verdict = await json({ purpose: "experiment:window-judge", system: "You judge replies in a learning app's comment thread. Be strict and specific.",
    schema: z.object({ verdicts: z.array(z.object({ label: z.string(), understood_reference: z.boolean().describe("Correctly understands what the viewer's comment refers to"), repeats_or_contradicts: z.boolean().describe("Repeats an explanation already given in the thread, or contradicts it"), score: z.number().describe("1-5 overall") })) }),
    effort: "medium", maxTokens: 4000,
    messages: [{ role: "user", content: `Full thread (oldest first):\n${before.map((t: any) => `${t.author === "me" ? "Viewer" : t.author}: ${t.body}`).join("\n")}\nViewer's new comment: "${me.body}"\n\nCandidate replies:\n${keys.map((k, i) => `${"ABCD"[i]}: ${replies[k]}`).join("\n\n")}\n\nJudge each candidate.` }] });
  const byWindow = Object.fromEntries(verdict.verdicts.map((x: any) => [keys["ABCD".indexOf(x.label)], x]));
  out.push({ id, depth: before.length, replies, byWindow });
  console.log(id, before.length, keys.map((_, i) => "").join(""), WINDOWS.map((w) => `${w}:${byWindow[String(w)]?.score}${byWindow[String(w)]?.understood_reference ? "" : "!ref"}${byWindow[String(w)]?.repeats_or_contradicts ? "!rep" : ""}`).join(" "));
}
writeFileSync(process.argv[2], JSON.stringify(out, null, 2));
process.exit(0);
