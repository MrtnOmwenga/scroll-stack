-- Follow-up angles: things worth a further video on a concept the viewer already met, each bringing
-- new information (an application, a worked problem, an edge case, what's underneath, a comparison).
-- Re-explaining the same idea is the reviews' job, not this. Planned once per concept by Haiku.
CREATE TABLE concept_angles (
  id          serial PRIMARY KEY,
  concept_id  text NOT NULL REFERENCES concepts(id),
  kind        text NOT NULL,   -- apply | problem | pitfall | internals | compare
  title       text NOT NULL,
  brief       text NOT NULL,
  position    int NOT NULL,
  video_id    int REFERENCES videos(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON concept_angles (concept_id, position);

-- Concepts whose angles have been planned (even when Haiku decided there are none)
CREATE TABLE concept_angle_plans (
  concept_id  text PRIMARY KEY REFERENCES concepts(id),
  planned_at  timestamptz NOT NULL DEFAULT now()
);
