-- Creators can reply with a drawing (a still from the video toolkit: tree, flow, array, code, comparison).
-- On messages it uses the existing image/image_note columns; comments get the same two.
ALTER TABLE comments ADD COLUMN IF NOT EXISTS image text;
ALTER TABLE comments ADD COLUMN IF NOT EXISTS image_note text;
