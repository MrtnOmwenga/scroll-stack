-- Direct messages with a creator: questions from anywhere (work, a podcast, docs) asked inside the app.
-- Each of my messages is tagged with the concept it's about (by the creator's reply model) so it feeds
-- the understanding assessment and the next review, like comments do.
CREATE TABLE IF NOT EXISTS messages (
  id          serial PRIMARY KEY,
  persona_id  text NOT NULL REFERENCES personas(id),
  author      text NOT NULL,                 -- 'me' or the persona id
  body        text NOT NULL,
  concept_id  text REFERENCES concepts(id),
  client_id   text UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  read_at     timestamptz
);
CREATE INDEX IF NOT EXISTS messages_persona ON messages (persona_id, id);
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS persona_id text REFERENCES personas(id);
ALTER TABLE concept_understanding ADD COLUMN IF NOT EXISTS last_message_id int NOT NULL DEFAULT 0;
