-- Reviews: short videos by a reviewer persona that bring back a concept when it's due.
-- They're ordinary rows in videos with type = 'review' and revisit_of = the video they review.
CREATE INDEX IF NOT EXISTS videos_review_idx ON videos (concept_id, created_at) WHERE type = 'review';
