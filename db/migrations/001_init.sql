-- Curriculum (seeded from curriculum/*.yaml)
CREATE TABLE tracks (
  id        text PRIMARY KEY,
  name      text NOT NULL,
  optional  boolean NOT NULL DEFAULT false,
  sources   jsonb NOT NULL DEFAULT '[]',
  position  int NOT NULL
);

CREATE TABLE personas (
  id      text PRIMARY KEY,
  name    text NOT NULL,
  handle  text NOT NULL,
  style   text NOT NULL,
  data    jsonb NOT NULL            -- full persona definition (voice, visuals, personality...)
);

CREATE TABLE concepts (
  id          text PRIMARY KEY,
  track_id    text NOT NULL REFERENCES tracks(id),
  title       text NOT NULL,
  kind        text NOT NULL DEFAULT 'concept',  -- concept | tip | compare
  persona_id  text NOT NULL REFERENCES personas(id),
  depth       int NOT NULL DEFAULT 0
);

CREATE TABLE concept_edges (
  concept_id  text NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
  prereq_id   text NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
  PRIMARY KEY (concept_id, prereq_id)
);
CREATE INDEX ON concept_edges (prereq_id);

-- Quizzes
CREATE TABLE quiz_questions (
  id          serial PRIMARY KEY,
  concept_id  text NOT NULL REFERENCES concepts(id),
  question    text NOT NULL,
  choices     jsonb NOT NULL,
  answer      int NOT NULL,
  why         text NOT NULL,
  source      text NOT NULL DEFAULT 'placement',  -- placement | feed | weekly
  video_id    int,
  UNIQUE (concept_id, question)
);

CREATE TABLE quiz_sessions (
  id           serial PRIMARY KEY,
  kind         text NOT NULL,                 -- placement | weekly
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz,
  state        jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE quiz_answers (
  id           serial PRIMARY KEY,
  session_id   int REFERENCES quiz_sessions(id),
  question_id  int NOT NULL REFERENCES quiz_questions(id),
  chosen       int NOT NULL,
  correct      boolean NOT NULL,
  confidence   text NOT NULL,                 -- sure | think | guess
  ms           int,
  answered_at  timestamptz NOT NULL DEFAULT now()
);

-- What I know, per concept
CREATE TABLE mastery (
  concept_id  text PRIMARY KEY REFERENCES concepts(id),
  level       text NOT NULL,   -- known | shaky | unknown | likely_known | likely_unknown
  source      text NOT NULL,   -- placement | inferred | feed | weekly
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Videos
CREATE TABLE videos (
  id            serial PRIMARY KEY,
  concept_id    text NOT NULL REFERENCES concepts(id),
  persona_id    text NOT NULL REFERENCES personas(id),
  type          text NOT NULL,   -- intro | deep | pattern | tip | revisit | compare
  title         text NOT NULL,
  script        jsonb NOT NULL,
  status        text NOT NULL DEFAULT 'draft',  -- draft | voiced | rendering | ready | failed
  error         text,
  file          text,            -- path under media/
  duration_s    real,
  pinned_question text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  ready_at      timestamptz
);
CREATE INDEX ON videos (status, ready_at);

CREATE TABLE watch_events (
  id          serial PRIMARY KEY,
  video_id    int NOT NULL REFERENCES videos(id),
  watched_ms  int NOT NULL,
  duration_ms int,
  completed   boolean NOT NULL DEFAULT false,
  at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON watch_events (video_id);
CREATE INDEX ON watch_events (at);

CREATE TABLE reactions (
  video_id    int PRIMARY KEY REFERENCES videos(id),
  liked       boolean NOT NULL DEFAULT false,
  saved       boolean NOT NULL DEFAULT false,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE comments (
  id          serial PRIMARY KEY,
  video_id    int NOT NULL REFERENCES videos(id),
  parent_id   int REFERENCES comments(id),
  author      text NOT NULL,     -- 'me' or a persona id
  body        text NOT NULL,
  client_id   text UNIQUE,       -- idempotency key from the phone outbox
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON comments (video_id);

CREATE TABLE notifications (
  id          serial PRIMARY KEY,
  kind        text NOT NULL,     -- reply | revisit | weekly
  title       text NOT NULL,
  body        text,
  video_id    int REFERENCES videos(id),
  comment_id  int REFERENCES comments(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  read_at     timestamptz
);

-- Spaced repetition per concept (FSRS-lite)
CREATE TABLE review_schedule (
  concept_id  text PRIMARY KEY REFERENCES concepts(id),
  due_at      timestamptz NOT NULL,
  interval_d  real NOT NULL,
  ease        real NOT NULL DEFAULT 2.5,
  reps        int NOT NULL DEFAULT 0,
  lapses      int NOT NULL DEFAULT 0
);

-- Chat (post-quiz review, weekly session)
CREATE TABLE chat_messages (
  id          serial PRIMARY KEY,
  session_id  int NOT NULL REFERENCES quiz_sessions(id),
  role        text NOT NULL,     -- user | assistant
  content     text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Generation jobs & spend
CREATE TABLE jobs (
  id          serial PRIMARY KEY,
  kind        text NOT NULL,     -- batch | render | reply
  payload     jsonb NOT NULL DEFAULT '{}',
  status      text NOT NULL DEFAULT 'queued',  -- queued | running | done | failed
  error       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  started_at  timestamptz,
  finished_at timestamptz
);

CREATE TABLE budget_ledger (
  id        serial PRIMARY KEY,
  at        timestamptz NOT NULL DEFAULT now(),
  provider  text NOT NULL,       -- anthropic | elevenlabs
  purpose   text NOT NULL,
  cost_usd  numeric(10,5) NOT NULL,
  meta      jsonb NOT NULL DEFAULT '{}'
);
