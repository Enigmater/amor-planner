ALTER TABLE telegram_links ADD COLUMN IF NOT EXISTS widgets_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE telegram_send_parts ADD COLUMN IF NOT EXISTS send_method text NOT NULL DEFAULT 'sendMessage';
ALTER TABLE telegram_send_parts ADD COLUMN IF NOT EXISTS widget_html text;
ALTER TABLE telegram_send_parts ADD COLUMN IF NOT EXISTS widget_data text;
ALTER TABLE telegram_send_parts ADD COLUMN IF NOT EXISTS widget_id uuid;
CREATE TABLE IF NOT EXISTS telegram_widgets (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 chat_id bigint NOT NULL, message_id bigint, kind text NOT NULL, source_id uuid,
 page integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(chat_id,message_id)
);
CREATE TABLE IF NOT EXISTS telegram_widget_actions (
 id text PRIMARY KEY, widget_id uuid NOT NULL REFERENCES telegram_widgets(id) ON DELETE CASCADE,
 owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 item_id uuid NOT NULL REFERENCES items(id) ON DELETE CASCADE,
 version integer NOT NULL, done boolean NOT NULL, used boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
