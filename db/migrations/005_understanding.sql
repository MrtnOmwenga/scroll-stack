-- What the AI concluded about my understanding of a concept from my comments (and quiz answers),
-- reassessed whenever I comment again. Drives when the concept comes back and what its review targets.
CREATE TABLE IF NOT EXISTS concept_understanding (
  concept_id       text PRIMARY KEY REFERENCES concepts(id),
  level            text NOT NULL,          -- solid | partial | confused
  summary          text NOT NULL,          -- what I seem to get
  gaps             jsonb NOT NULL DEFAULT '[]',  -- specific misconceptions / open questions
  revisit_days     real NOT NULL,
  reason           text NOT NULL,
  last_comment_id  int NOT NULL,           -- newest of my comments this assessment saw
  assessed_at      timestamptz NOT NULL DEFAULT now()
);
