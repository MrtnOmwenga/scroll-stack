-- German course (server/src/de/). Separate de_* tables: nothing here touches Scroll Stack's own tables.

-- Every answer given on a card
CREATE TABLE de_answers (
  id           serial PRIMARY KEY,
  card_id      text NOT NULL,
  round_id     text NOT NULL,
  concept      text,
  kind         text NOT NULL,            -- new | review | mistake | practice
  correct      boolean NOT NULL,
  given        text,
  answered_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX de_answers_at ON de_answers (answered_at);

-- New-material rounds you've finished (the course position)
CREATE TABLE de_progress (
  round_id  text PRIMARY KEY,
  unit      text NOT NULL,
  done_at   timestamptz NOT NULL DEFAULT now()
);

-- Spaced schedule. key = 'concept:<id>' or 'mistake:<id>'
CREATE TABLE de_schedule (
  key         text PRIMARY KEY,
  due_at      timestamptz NOT NULL,
  step        int NOT NULL DEFAULT 0,     -- position on the ladder 1 d, 3 d, 7 d, 3 wk, 2 mo
  reps        int NOT NULL DEFAULT 0,
  lapses      int NOT NULL DEFAULT 0,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX de_schedule_due ON de_schedule (due_at);

-- A wrong answer, kept until it has been answered right twice in a row (in new sentences)
CREATE TABLE de_mistakes (
  id          serial PRIMARY KEY,
  card_id     text NOT NULL,
  concept     text,
  prompt      text NOT NULL,
  given       text,
  correct     text NOT NULL,
  streak      int NOT NULL DEFAULT 0,
  resolved    boolean NOT NULL DEFAULT false,
  source      text NOT NULL DEFAULT 'app',   -- app | laptop (imported from progress.md)
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Review cards not tied to a unit: written by Claude on the laptop (content/reviews/*.yaml) or topped up by Haiku
CREATE TABLE de_review_pool (
  id          text PRIMARY KEY,               -- card id
  concept     text NOT NULL,
  card        jsonb NOT NULL,
  source      text NOT NULL DEFAULT 'claude',
  last_used   timestamptz,
  uses        int NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX de_review_pool_concept ON de_review_pool (concept);

-- ? Frag: a thread per card (or general), with the tutor
CREATE TABLE de_threads (
  id          serial PRIMARY KEY,
  card_id     text,
  concept     text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE de_messages (
  id          serial PRIMARY KEY,
  thread_id   int NOT NULL REFERENCES de_threads(id) ON DELETE CASCADE,
  author      text NOT NULL,                  -- me | tutor
  body        text NOT NULL,
  for_laptop  boolean NOT NULL DEFAULT false, -- "Für den Laptop": goes into the daily report
  client_id   text UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Words tapped for a look-up (shows which words are shaky)
CREATE TABLE de_lookups (
  id    serial PRIMARY KEY,
  word  text NOT NULL,
  at    timestamptz NOT NULL DEFAULT now()
);

-- Switches: review_only, more_new, new_share
CREATE TABLE de_settings (
  key    text PRIMARY KEY,
  value  jsonb NOT NULL
);
