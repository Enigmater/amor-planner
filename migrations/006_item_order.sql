ALTER TABLE checklists ADD COLUMN IF NOT EXISTS item_order jsonb NOT NULL DEFAULT '[]';
