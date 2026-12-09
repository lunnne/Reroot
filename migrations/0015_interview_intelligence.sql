-- Interview Intelligence (issue #51). Scope approved by the owner for LOCAL and TEST databases
-- only; it does not authorize a remote or production migration. Additive: 0012-0014 and every
-- existing table are untouched.
--
-- interview_versions: append-only versions of one STAR practice answer per application, language
--   and question. The question set itself is computed from current records and is never stored.
-- interview_version_facts: the confirmed facts a version cites, so deleting a fact removes what it fed.

CREATE TABLE interview_versions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  application_id TEXT NOT NULL,
  language TEXT NOT NULL CHECK(language IN ('de','en')),
  kind TEXT NOT NULL CHECK(kind IN ('star_answer')),
  question_id TEXT NOT NULL CHECK(length(question_id) BETWEEN 1 AND 60),
  seq INTEGER NOT NULL CHECK(seq >= 1),
  version TEXT NOT NULL CHECK(length(version) BETWEEN 1 AND 40),
  review_status TEXT NOT NULL CHECK(review_status IN ('draft','reviewed')),
  content TEXT NOT NULL CHECK(json_valid(content) AND json_type(content)='object' AND length(content) <= 40000),
  basis TEXT NOT NULL CHECK(json_valid(basis) AND json_type(basis)='object' AND length(basis) <= 8000),
  created_revision INTEGER NOT NULL CHECK(created_revision > 0),
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id),
  UNIQUE (user_id, application_id, language, question_id, seq),
  FOREIGN KEY (user_id, application_id) REFERENCES applications(user_id, id) ON DELETE CASCADE
);
CREATE INDEX interview_versions_question ON interview_versions(user_id, application_id, language, question_id, seq);

CREATE TABLE interview_version_facts (
  user_id TEXT NOT NULL,
  version_id TEXT NOT NULL,
  fact_id TEXT NOT NULL,
  PRIMARY KEY (user_id, version_id, fact_id),
  FOREIGN KEY (user_id, version_id) REFERENCES interview_versions(user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, fact_id) REFERENCES career_facts(user_id, id) ON DELETE CASCADE
);

CREATE TRIGGER interview_versions_append_only BEFORE UPDATE ON interview_versions
BEGIN
  SELECT RAISE(ABORT, 'interview versions are append-only');
END;

-- Deleting a cited fact removes the version that quoted it.
CREATE TRIGGER interview_version_fact_removed AFTER DELETE ON interview_version_facts
BEGIN
  DELETE FROM interview_versions WHERE user_id = OLD.user_id AND id = OLD.version_id;
END;
