-- "Ask anyone": one group chat with every creator. A question there goes to whoever fits best.
-- Room messages live with direct messages, flagged; persona_id is the creator who answered (on my messages too,
-- once routed), so a room question counts toward understanding exactly like a direct message.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS room boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS messages_room ON messages (id) WHERE room;
