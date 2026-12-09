-- Professional Profile and Portfolio Studio (issue #49). Scope approved by the owner for LOCAL and
-- TEST databases only; it does not authorize a remote or production migration. Additive: 0012,
-- 0013 and every existing table are untouched.
--
-- profile_versions: append-only versions of one LinkedIn draft, Xing draft or portfolio case study
--   per scope (the general profile, a saved market family, or one case subject) and language.
-- profile_version_facts: the confirmed facts a version cites, so deleting a fact removes what it fed.

CREATE TABLE profile_versions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  -- 'general', a saved market family id, or 'case:<subject>:<family or general>'.
  scope TEXT NOT NULL CHECK(length(scope) BETWEEN 1 AND 120),
  language TEXT NOT NULL CHECK(language IN ('de','en')),
  kind TEXT NOT NULL CHECK(kind IN ('linkedin_profile','xing_profile','portfolio_case')),
  seq INTEGER NOT NULL CHECK(seq >= 1),
  version TEXT NOT NULL CHECK(length(version) BETWEEN 1 AND 40),
  review_status TEXT NOT NULL CHECK(review_status IN ('draft','reviewed')),
  content TEXT NOT NULL CHECK(json_valid(content) AND json_type(content)='object' AND length(content) <= 60000),
  basis TEXT NOT NULL CHECK(json_valid(basis) AND json_type(basis)='object' AND length(basis) <= 8000),
  created_revision INTEGER NOT NULL CHECK(created_revision > 0),
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id),
  UNIQUE (user_id, scope, language, kind, seq)
);
CREATE INDEX profile_versions_scope ON profile_versions(user_id, scope, language, kind, seq);

CREATE TABLE profile_version_facts (
  user_id TEXT NOT NULL,
  version_id TEXT NOT NULL,
  fact_id TEXT NOT NULL,
  PRIMARY KEY (user_id, version_id, fact_id),
  FOREIGN KEY (user_id, version_id) REFERENCES profile_versions(user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, fact_id) REFERENCES career_facts(user_id, id) ON DELETE CASCADE
);

CREATE TRIGGER profile_versions_append_only BEFORE UPDATE ON profile_versions
BEGIN
  SELECT RAISE(ABORT, 'profile versions are append-only');
END;

-- Deleting a cited fact removes the version that quoted it.
CREATE TRIGGER profile_version_fact_removed AFTER DELETE ON profile_version_facts
BEGIN
  DELETE FROM profile_versions WHERE user_id = OLD.user_id AND id = OLD.version_id;
END;
