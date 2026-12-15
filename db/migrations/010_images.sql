-- Images in direct messages and Ask anyone: a screenshot of an error, code, a diagram, a whiteboard photo.
-- The file lives under media/uploads/; image_note is the creator's one-line description, written with the reply,
-- so later replies and topic memory know what the image showed without sending it again.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS image text;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS image_note text;
ALTER TABLE video_requests ADD COLUMN IF NOT EXISTS image text;
