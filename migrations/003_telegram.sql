CREATE TABLE IF NOT EXISTS telegram_links (
 owner_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 telegram_id bigint NOT NULL UNIQUE, chat_id bigint NOT NULL, display_name text NOT NULL,
 status text NOT NULL DEFAULT 'active', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS telegram_challenges (
 id uuid PRIMARY KEY, start_hash text UNIQUE NOT NULL, browser_hash text UNIQUE NOT NULL,
 purpose text NOT NULL, owner_id uuid REFERENCES users(id) ON DELETE CASCADE,
 short_code text NOT NULL, expires_at timestamptz NOT NULL,
 telegram_id bigint, chat_id bigint, display_name text, confirmed boolean NOT NULL DEFAULT false,
 consumed boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS telegram_bot_state (id integer PRIMARY KEY, next_update bigint NOT NULL DEFAULT 0, username text);
INSERT INTO telegram_bot_state(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS telegram_updates (id bigint PRIMARY KEY, processed_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS telegram_actions (
 id text PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
 version integer NOT NULL, action text NOT NULL, used boolean NOT NULL DEFAULT false,
 expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS telegram_send_parts (
 job_id uuid NOT NULL REFERENCES scheduled_jobs(id) ON DELETE CASCADE,
 part integer NOT NULL, text text NOT NULL, status text NOT NULL DEFAULT 'pending',
 attempts integer NOT NULL DEFAULT 0, message_id bigint, reason text,
 updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(job_id,part)
);
ALTER TABLE scheduled_jobs ADD COLUMN IF NOT EXISTS retry_at timestamptz;
