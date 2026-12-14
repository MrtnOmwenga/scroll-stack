-- Videos made on request: "#video" in a comment or a direct message asks a reviewer to explain it in a video.
CREATE TABLE IF NOT EXISTS video_requests (
  id              serial PRIMARY KEY,
  question        text NOT NULL,                       -- what the viewer wrote, tags removed
  concept_id      text REFERENCES concepts(id),
  reviewer_id     text NOT NULL REFERENCES personas(id),
  source_video_id int REFERENCES videos(id),           -- the video it was asked under, or one on the same concept
  comment_id      int REFERENCES comments(id),         -- the reply that becomes the video (comments)
  message_id      int REFERENCES messages(id),         -- or the message that does (direct messages)
  video_id        int REFERENCES videos(id),
  status          text NOT NULL DEFAULT 'queued',      -- queued | making | ready | failed
  error           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  done_at         timestamptz
);
CREATE INDEX IF NOT EXISTS video_requests_status ON video_requests (status, id);
-- a reply that is a video
ALTER TABLE comments ADD COLUMN IF NOT EXISTS answer_video_id int REFERENCES videos(id);
ALTER TABLE messages ADD COLUMN IF NOT EXISTS answer_video_id int REFERENCES videos(id);
