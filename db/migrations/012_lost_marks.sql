-- "Lost me here": one tap on a video, no typing. Records where I got lost and what the narration was saying
-- there; the concept's understanding check and its next review read these alongside my comments.
CREATE TABLE IF NOT EXISTS lost_marks (
  id serial PRIMARY KEY,
  video_id integer NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  concept_id text NOT NULL REFERENCES concepts(id),
  position_s real NOT NULL,
  excerpt text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lost_marks_concept ON lost_marks (concept_id, id);
ALTER TABLE concept_understanding ADD COLUMN IF NOT EXISTS last_mark_id integer NOT NULL DEFAULT 0;
