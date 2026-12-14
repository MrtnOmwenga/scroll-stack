-- Which concept a comment is about. Usually the video's own concept, but a question can be about something else
-- (a question under a binary search video about B-trees counts toward B-trees). Null on older comments: use the video's.
ALTER TABLE comments ADD COLUMN IF NOT EXISTS concept_id text REFERENCES concepts(id);

-- Questions that ran ahead of the curriculum, saved for the concept's own video to open with.
CREATE TABLE IF NOT EXISTS parked_questions (
  id                serial PRIMARY KEY,
  concept_id        text NOT NULL REFERENCES concepts(id),
  question          text NOT NULL,                     -- what the viewer wrote, tags removed
  comment_id        int REFERENCES comments(id) ON DELETE CASCADE,
  message_id        int REFERENCES messages(id) ON DELETE CASCADE,
  persona_id        text REFERENCES personas(id),      -- whose chat a message was in
  created_at        timestamptz NOT NULL DEFAULT now(),
  answered_video_id int REFERENCES videos(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS parked_questions_open ON parked_questions (concept_id) WHERE answered_video_id IS NULL;

-- "#now": concepts to make next, with whatever prerequisites I haven't seen, ahead of the normal order.
CREATE TABLE IF NOT EXISTS concept_pulls (
  concept_id text PRIMARY KEY REFERENCES concepts(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
