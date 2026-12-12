-- Phone push tokens (Expo)
CREATE TABLE devices (
  token       text PRIMARY KEY,
  created_at  timestamptz NOT NULL DEFAULT now(),
  last_seen   timestamptz NOT NULL DEFAULT now()
);

-- Answers to quiz cards in the feed (placement answers stay in quiz_answers)
CREATE TABLE feed_answers (
  id           serial PRIMARY KEY,
  question_id  int NOT NULL REFERENCES quiz_questions(id),
  chosen       int NOT NULL,
  correct      boolean NOT NULL,
  answered_at  timestamptz NOT NULL DEFAULT now()
);

-- Feed revisits: a video re-shown because its concept is due for review
ALTER TABLE videos ADD COLUMN IF NOT EXISTS revisit_of int REFERENCES videos(id);
