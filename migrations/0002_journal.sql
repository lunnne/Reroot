CREATE TABLE journal_changes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  PRIMARY KEY (user_id, revision)
);
CREATE TRIGGER journal_sequence BEFORE INSERT ON journal_changes
WHEN NEW.revision != (SELECT coalesce(max(revision),0)+1 FROM journal_changes WHERE user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'journal_revision_conflict'); END;

CREATE TABLE career_facts (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL, content TEXT NOT NULL CHECK(json_valid(content)), PRIMARY KEY(user_id,id)
);
CREATE TABLE interview_turns (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL, content TEXT NOT NULL CHECK(json_valid(content)), PRIMARY KEY(user_id,id)
);
CREATE TABLE opportunities (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL, fingerprint TEXT NOT NULL, content TEXT NOT NULL CHECK(json_valid(content)),
  PRIMARY KEY(user_id,id), UNIQUE(user_id,fingerprint)
);
CREATE TABLE career_insights (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL CHECK(json_valid(content))
);
CREATE TABLE ai_usage (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL, model TEXT NOT NULL, price_version TEXT NOT NULL, task TEXT NOT NULL,
  cache_key TEXT NOT NULL, reservation INTEGER NOT NULL CHECK(reservation>0),
  actual INTEGER, input_tokens INTEGER, output_tokens INTEGER, result TEXT
);
CREATE INDEX ai_usage_period ON ai_usage(created_at);
CREATE INDEX ai_cache ON ai_usage(user_id,cache_key);
