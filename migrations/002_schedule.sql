CREATE TABLE IF NOT EXISTS task_series (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 template jsonb NOT NULL, anchor_date text NOT NULL, next_index integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS task_occurrences (
 task_id uuid PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,
 series_id uuid NOT NULL REFERENCES task_series(id) ON DELETE CASCADE,
 occurrence integer NOT NULL, UNIQUE(series_id,occurrence)
);
CREATE TABLE IF NOT EXISTS scheduled_jobs (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 logical_key text UNIQUE NOT NULL, source_kind text NOT NULL, source_id uuid NOT NULL,
 source_version integer NOT NULL, due_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'pending', payload jsonb, reason text,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS jobs_due ON scheduled_jobs(status,due_at);
CREATE INDEX IF NOT EXISTS jobs_owner_source ON scheduled_jobs(owner_id,source_kind,source_id);
CREATE TABLE IF NOT EXISTS scheduler_state (
 owner_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 started_at timestamptz NOT NULL
);
