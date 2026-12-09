-- Application Studio materials (issue #47). Scope approved by the owner for LOCAL and TEST databases
-- only; it does not authorize a remote or production migration. Additive: 0012 (document_versions)
-- and application_drafts are untouched and keep working beside these tables, and no existing kind
-- is coerced into a new one.
--
-- material_versions: append-only versions of one motivation letter or application email per saved
--   application and language. The document JSON is validated by the application (Zod) and bounded here.
-- material_version_facts: the confirmed facts a version cites, so deleting a fact removes what it fed.

CREATE TABLE material_versions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  application_id TEXT NOT NULL,
  language TEXT NOT NULL CHECK(language IN ('de','en')),
  kind TEXT NOT NULL CHECK(kind IN ('motivation_letter','application_email')),
  seq INTEGER NOT NULL CHECK(seq >= 1),
  version TEXT NOT NULL CHECK(length(version) BETWEEN 1 AND 40),
  review_status TEXT NOT NULL CHECK(review_status IN ('draft','reviewed')),
  content TEXT NOT NULL CHECK(json_valid(content) AND json_type(content)='object' AND length(content) <= 40000),
  -- Pins the version was made against: profile key and revision, header revision, job review revision.
  basis TEXT NOT NULL CHECK(json_valid(basis) AND json_type(basis)='object' AND length(basis) <= 8000),
  created_revision INTEGER NOT NULL CHECK(created_revision > 0),
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id),
  UNIQUE (user_id, application_id, language, kind, seq),
  FOREIGN KEY (user_id, application_id) REFERENCES applications(user_id, id) ON DELETE CASCADE
);
CREATE INDEX material_versions_scope ON material_versions(user_id, application_id, language, kind, seq);

CREATE TABLE material_version_facts (
  user_id TEXT NOT NULL,
  version_id TEXT NOT NULL,
  fact_id TEXT NOT NULL,
  PRIMARY KEY (user_id, version_id, fact_id),
  FOREIGN KEY (user_id, version_id) REFERENCES material_versions(user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, fact_id) REFERENCES career_facts(user_id, id) ON DELETE CASCADE
);

-- Append-only: a stored version is never edited. A change is a new version with the next seq.
CREATE TRIGGER material_versions_append_only BEFORE UPDATE ON material_versions
BEGIN
  SELECT RAISE(ABORT, 'material versions are append-only');
END;

-- Deleting a cited fact removes the version that quoted it, so deleted private text does not
-- survive in a letter or email.
CREATE TRIGGER material_version_fact_removed AFTER DELETE ON material_version_facts
BEGIN
  DELETE FROM material_versions WHERE user_id = OLD.user_id AND id = OLD.version_id;
END;
