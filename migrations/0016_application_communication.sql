-- Application Communication (issue #53). Scope approved by the owner for LOCAL and TEST databases
-- only (answer "0016 로컬·테스트 한정 승인"); it does not authorize a remote or production migration.
-- Additive: 0012-0015 and every existing table are untouched. material_versions keeps its two kinds.
--
-- communication_versions: append-only versions of one follow-up, thank-you or status-inquiry draft
--   per application, language and kind. Nothing here sends, schedules or notifies.
-- communication_version_facts: the confirmed facts a version cites, so deleting a fact removes what it fed.

CREATE TABLE communication_versions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  application_id TEXT NOT NULL,
  language TEXT NOT NULL CHECK(language IN ('de','en')),
  kind TEXT NOT NULL CHECK(kind IN ('application_follow_up','interview_thank_you','status_inquiry')),
  seq INTEGER NOT NULL CHECK(seq >= 1),
  version TEXT NOT NULL CHECK(length(version) BETWEEN 1 AND 40),
  review_status TEXT NOT NULL CHECK(review_status IN ('draft','reviewed')),
  content TEXT NOT NULL CHECK(json_valid(content) AND json_type(content)='object' AND length(content) <= 40000),
  basis TEXT NOT NULL CHECK(json_valid(basis) AND json_type(basis)='object' AND length(basis) <= 8000),
  created_revision INTEGER NOT NULL CHECK(created_revision > 0),
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id),
  UNIQUE (user_id, application_id, language, kind, seq),
  FOREIGN KEY (user_id, application_id) REFERENCES applications(user_id, id) ON DELETE CASCADE
);
CREATE INDEX communication_versions_scope ON communication_versions(user_id, application_id, language, kind, seq);

CREATE TABLE communication_version_facts (
  user_id TEXT NOT NULL,
  version_id TEXT NOT NULL,
  fact_id TEXT NOT NULL,
  PRIMARY KEY (user_id, version_id, fact_id),
  FOREIGN KEY (user_id, version_id) REFERENCES communication_versions(user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, fact_id) REFERENCES career_facts(user_id, id) ON DELETE CASCADE
);

CREATE TRIGGER communication_versions_append_only BEFORE UPDATE ON communication_versions
BEGIN
  SELECT RAISE(ABORT, 'communication versions are append-only');
END;

-- Deleting a cited fact removes the version that quoted it.
CREATE TRIGGER communication_version_fact_removed AFTER DELETE ON communication_version_facts
BEGIN
  DELETE FROM communication_versions WHERE user_id = OLD.user_id AND id = OLD.version_id;
END;
