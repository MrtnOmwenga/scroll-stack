-- Reviews from what he looks up and asks (26 Dec): tapped words keep the sentence they were tapped in; translated
-- texts are logged; `harvested_at` marks what has already been turned into review cards (server/src/de/harvest.ts).
ALTER TABLE de_lookups ADD COLUMN sentence text;
ALTER TABLE de_lookups ADD COLUMN harvested_at timestamptz;

CREATE TABLE de_translations (
  id            serial PRIMARY KEY,
  text          text NOT NULL,
  en            text NOT NULL,
  at            timestamptz NOT NULL DEFAULT now(),
  harvested_at  timestamptz
);

ALTER TABLE de_messages ADD COLUMN harvested_at timestamptz;
