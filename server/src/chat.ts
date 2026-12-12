// One turn of a study-room chat (placement or weekly). History lives in chat_messages.
// An empty message opens the chat, or returns the last reply when reopening an existing one.
import { sql } from "./db/index.ts";
import { text } from "./llm.ts";

export async function chatHistory(sessionId: number) {
  return sql`SELECT role, content, created_at FROM chat_messages WHERE session_id = ${sessionId} ORDER BY id`;
}

export async function chatTurn(o: { sessionId: number; message?: string; system: string; context: string; purpose: string }) {
  const msg = (o.message ?? "").trim();
  if (!msg) {
    const [last] = await sql`SELECT content FROM chat_messages WHERE session_id = ${o.sessionId} AND role = 'assistant' ORDER BY id DESC LIMIT 1`;
    if (last) return { reply: last.content as string };
  } else await sql`INSERT INTO chat_messages (session_id, role, content) VALUES (${o.sessionId}, 'user', ${msg})`;

  const history = await sql<{ role: "user" | "assistant"; content: string }[]>`
    SELECT role, content FROM chat_messages WHERE session_id = ${o.sessionId} ORDER BY id`;
  const messages = [
    { role: "user" as const, content: o.context + (history.length ? "" : "\n\nStart the conversation.") },
    ...(history.length ? [{ role: "assistant" as const, content: "Got it, I have their results." }] : []),
    ...history.map((h) => ({ role: h.role, content: h.content })),
  ];
  const reply = await text({ purpose: o.purpose, system: o.system, messages, effort: "medium", maxTokens: 4000 });
  await sql`INSERT INTO chat_messages (session_id, role, content) VALUES (${o.sessionId}, 'assistant', ${reply})`;
  return { reply };
}
