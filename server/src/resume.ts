import { sql } from "./db/index.ts";
import { answerComment } from "./routes/feed.ts";
import { answerMessage } from "./routes/messages.ts";

/**
 * Replies are written in the background after a comment or message is stored, so a restart in the middle loses
 * them. At startup, answer anything of mine from the last 6 hours that nobody has answered yet: a comment with no
 * reply under it, or a message with nothing from a creator after it in the same chat.
 */
export async function resumeReplies(log: (m: string) => void) {
  const comments = await sql`SELECT c.id FROM comments c
    WHERE c.author = 'me' AND c.created_at > now() - interval '6 hours'
      AND NOT EXISTS (SELECT 1 FROM comments r WHERE r.parent_id = c.id AND r.author <> 'me')
    ORDER BY c.id`;
  const messages = await sql`SELECT m.id FROM messages m
    WHERE m.author = 'me' AND m.created_at > now() - interval '6 hours'
      AND NOT EXISTS (SELECT 1 FROM messages r WHERE r.id > m.id AND r.author <> 'me'
        AND r.room = m.room AND (m.room OR r.persona_id = m.persona_id))
    ORDER BY m.id`;
  if (!comments.length && !messages.length) return;
  log(`[resume] answering ${comments.length} comment(s) and ${messages.length} message(s) cut off by a restart`);
  for (const c of comments) await answerComment(c.id, log).catch((e) => log(`[resume] comment ${c.id} failed: ${e}`));
  for (const m of messages) await answerMessage(m.id, log).catch((e) => log(`[resume] message ${m.id} failed: ${e}`));
}
