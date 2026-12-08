CREATE TABLE briefing_runs (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL CHECK(length(id)=36),
  kind TEXT NOT NULL CHECK(kind='manual'),
  idempotency_key TEXT NOT NULL CHECK(length(idempotency_key)=36),
  state TEXT NOT NULL CHECK(state IN ('queued','running','failed','stale','complete')),
  checkpoint INTEGER NOT NULL DEFAULT 0 CHECK(checkpoint BETWEEN 0 AND 5),
  journal_revision INTEGER NOT NULL CHECK(journal_revision>=0),
  profile_revision INTEGER NOT NULL CHECK(profile_revision>=0),
  profile_key TEXT NOT NULL CHECK(length(profile_key)=64),
  config_version TEXT NOT NULL CHECK(length(config_version) BETWEEN 1 AND 100),
  local_day TEXT NOT NULL CHECK(local_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  lease_token TEXT CHECK(lease_token IS NULL OR length(lease_token)=36),
  lease_until INTEGER CHECK(lease_until IS NULL OR lease_until>0),
  error_code TEXT CHECK(error_code IS NULL OR error_code IN ('stage_failed','input_changed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id,id),
  UNIQUE (user_id,kind,idempotency_key),
  CHECK((state='running') = (lease_token IS NOT NULL AND lease_until IS NOT NULL)),
  CHECK((lease_token IS NULL) = (lease_until IS NULL)),
  CHECK((state='complete') = (checkpoint=5)),
  CHECK((state='failed' AND error_code IS 'stage_failed') OR
        (state='stale' AND error_code IS 'input_changed') OR
        (state IN ('queued','running','complete') AND error_code IS NULL))
);
CREATE UNIQUE INDEX briefing_one_active ON briefing_runs(user_id)
  WHERE state IN ('queued','running');

CREATE TABLE briefing_checkpoints (
  user_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  stage INTEGER NOT NULL CHECK(stage BETWEEN 1 AND 5),
  content TEXT NOT NULL CHECK(length(content)<=12000 AND json_valid(content) AND json_type(content)='object'),
  PRIMARY KEY (user_id,run_id,stage),
  FOREIGN KEY (user_id,run_id) REFERENCES briefing_runs(user_id,id) ON DELETE CASCADE
);

CREATE TABLE briefing_archive (
  user_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  content TEXT NOT NULL CHECK(length(content)<=12000 AND json_valid(content) AND json_type(content)='object'),
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id,run_id),
  FOREIGN KEY (user_id,run_id) REFERENCES briefing_runs(user_id,id) ON DELETE CASCADE
);
CREATE INDEX briefing_archive_recency ON briefing_archive(user_id,created_at DESC,run_id DESC);
