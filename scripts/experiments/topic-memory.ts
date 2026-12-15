// Decision 001: answers comments that refer to other threads with the old context (every comment on the video)
// and with the new one (last turns + topic memory, limited to what existed at the time), twice each, and has Opus
// judge each pair blind. Usage: node scripts/experiments/topic-memory.ts out.json
import { writeFileSync } from "node:fs";
import { z } from "zod";
import { sql } from "../../server/src/db/index.ts";
import { json } from "../../server/src/llm.ts";
import { LEARNER } from "../../server/src/learner.ts";
import { recentTurns, topicMemory, turnsText } from "../../server/src/memory.ts";

const IDS = [38, 41, 43]; // comments whose references point at another video's thread
const SYSTEM = `You play an AI "creator" persona replying in the comment section of a short educational video in a personal app that teaches computer science.
The viewer: ${LEARNER}
Answer the actual question directly, 25-90 words, plain text, in the persona's voice. Give the complete answer.`;
const out: any[] = [];
for (const id of IDS) for (const rep of [1, 2]) {
  const [c] = await sql`SELECT cm.*, coalesce(cm.concept_id, v.concept_id) AS cid, v.title, v.script, p.name, p.data
    FROM comments cm JOIN videos v ON v.id = cm.video_id JOIN personas p ON p.id = v.persona_id WHERE cm.id = ${id}`;
  const s = c.script;
  const narration = Array.isArray(s.scenes) ? s.scenes.map((x: any) => x.narration).join(" ") : [s.body, s.ask].join(" ");
  const old = await sql`SELECT author, body FROM comments WHERE video_id = ${c.video_id} AND id < ${id} ORDER BY id`;
  const turns = (await recentTurns({ commentId: id })).slice(0, -1);
  const ctx = {
    before: `Comment thread so far (oldest first):\n${old.map((t) => `${t.author === "me" ? "Viewer" : t.author}: ${t.body}`).join("\n") || "(none)"}`,
    after: `This thread, latest turns (oldest first):\n${turnsText(turns) || "(it's a new comment)"}${await topicMemory(c.cid, { commentIds: [...turns.map((t) => t.id), id] }, c.created_at)}`,
  };
  const replies: Record<string, string> = {};
  for (const k of ["before", "after"] as const) {
    replies[k] = (await json({ purpose: "experiment:memory", system: SYSTEM, schema: z.object({ reply: z.string() }), effort: "low", maxTokens: 3000,
      messages: [{ role: "user", content: `You are ${c.name}. ${String(c.data.personality ?? "").trim()}\nVideo: "${c.title}". What it said: ${narration}\n${ctx[k]}\n\nThe viewer's new comment: "${c.body}"\nWrite your reply.` }] })).reply;
  }
  // the judge sees everything the viewer had seen in comments by then, across videos
  const hist = await sql`SELECT v.title, cm.author, cm.body FROM comments cm JOIN videos v ON v.id = cm.video_id
    WHERE cm.created_at < ${c.created_at} ORDER BY cm.id`;
  const flip = Math.random() < 0.5;
  const [A, B] = flip ? ["after", "before"] : ["before", "after"];
  const j = await json({ purpose: "experiment:memory-judge", system: "You judge replies in a learning app. Be strict and specific.", effort: "medium", maxTokens: 3000,
    schema: z.object({ better: z.enum(["A", "B", "tie"]), why: z.string() }),
    messages: [{ role: "user", content: `Everything the viewer had seen in comments by then, across videos (oldest first):\n${hist.map((h) => `[${h.title}] ${h.author === "me" ? "Viewer" : h.author}: ${h.body}`).join("\n")}\n\nViewer's new comment: "${c.body}"\n\nA: ${replies[A]}\n\nB: ${replies[B]}\n\nWhich reply better builds on what the viewer has already been told (uses their earlier examples, doesn't re-explain what they've got, catches what they still don't), while answering correctly? One sentence why.` }] });
  const winner = j.better === "tie" ? "tie" : j.better === "A" ? A : B;
  out.push({ id, rep, winner, why: j.why, replies });
  console.log(id, rep, winner, "|", j.why);
}
writeFileSync(process.argv[2], JSON.stringify(out, null, 2));
process.exit(0);
