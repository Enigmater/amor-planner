ALTER TABLE telegram_actions ADD COLUMN group_id uuid;
ALTER TABLE telegram_actions ADD COLUMN result jsonb;
ALTER TABLE telegram_send_parts ADD COLUMN entities jsonb NOT NULL DEFAULT '[]';
