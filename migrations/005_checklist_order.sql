ALTER TABLE users ADD COLUMN IF NOT EXISTS checklist_order jsonb NOT NULL DEFAULT '[]';
