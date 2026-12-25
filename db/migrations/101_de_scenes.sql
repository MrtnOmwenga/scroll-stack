-- Review scenes (content/scenes/*.yaml): one situation with several cards on several concepts, like a book section.
-- Tracks when each was last used, so the same scene doesn't come back too soon.
CREATE TABLE IF NOT EXISTS de_scene_use (
  scene_id text PRIMARY KEY,
  last_used timestamptz NOT NULL DEFAULT now(),
  uses int NOT NULL DEFAULT 1
);
