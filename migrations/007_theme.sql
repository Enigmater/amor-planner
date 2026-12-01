ALTER TABLE users ADD COLUMN theme text NOT NULL DEFAULT 'graphite' CHECK (theme IN ('light','sage','graphite','twilight'));
