-- CV Studio (issue #45). Scope approved by the owner for LOCAL and TEST databases only; it does not
-- authorize a remote or production migration. Additive: nothing here changes an existing table or
-- row, 0009 to 0011 are untouched, and application_drafts keeps working beside these tables.
--
-- master_entries: the owner's structured record (header, employment, education, project, language,
--   qualification, skill). Exact titles, employers and dates are the owner's own words.
-- master_entry_facts: the confirmed facts that support an entry. A bullet in a CV comes from these.
-- document_versions: append-only versions of one CV or cover letter per application and language.
-- document_version_facts: the facts a version cites, so deleting a fact removes what it fed.

CREATE TABLE master_entries (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('header','employment','education','project','language','qualification','skill')),
  version TEXT NOT NULL CHECK(length(version) BETWEEN 1 AND 40),
  -- Validated by the application (Zod) and bounded here. No raw uploaded CV is stored.
  content TEXT NOT NULL CHECK(json_valid(content) AND json_type(content)='object' AND length(content) <= 8000),
  created_revision INTEGER NOT NULL CHECK(created_revision > 0),
  updated_revision INTEGER NOT NULL CHECK(updated_revision >= created_revision),
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX master_entries_kind ON master_entries(user_id, kind);

CREATE TABLE master_entry_facts (
  user_id TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  fact_id TEXT NOT NULL,
  position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 7),
  PRIMARY KEY (user_id, entry_id, fact_id),
  FOREIGN KEY (user_id, entry_id) REFERENCES master_entries(user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, fact_id) REFERENCES career_facts(user_id, id) ON DELETE CASCADE
);

CREATE TABLE document_versions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  -- NULL for a generic document that belongs to no application.
  application_id TEXT,
  -- 'generic' or the application id: SQLite treats NULLs as distinct, so uniqueness uses this.
  scope TEXT NOT NULL CHECK(length(scope) BETWEEN 1 AND 64),
  language TEXT NOT NULL CHECK(language IN ('de','en')),
  document_type TEXT NOT NULL CHECK(document_type IN ('cv','letter')),
  variant TEXT NOT NULL CHECK(variant IN ('generic','tailored')),
  seq INTEGER NOT NULL CHECK(seq >= 1),
  version TEXT NOT NULL CHECK(length(version) BETWEEN 1 AND 40),
  review_status TEXT NOT NULL CHECK(review_status IN ('draft','reviewed')),
  content TEXT NOT NULL CHECK(json_valid(content) AND json_type(content)='object' AND length(content) <= 60000),
  -- Pins the version was made against: profile key and revision, entry revisions, job review revision.
  basis TEXT NOT NULL CHECK(json_valid(basis) AND json_type(basis)='object' AND length(basis) <= 8000),
  created_revision INTEGER NOT NULL CHECK(created_revision > 0),
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id),
  UNIQUE (user_id, scope, language, document_type, variant, seq),
  FOREIGN KEY (user_id, application_id) REFERENCES applications(user_id, id) ON DELETE CASCADE
);
CREATE INDEX document_versions_scope ON document_versions(user_id, scope, language, document_type, variant, seq);

CREATE TABLE document_version_facts (
  user_id TEXT NOT NULL,
  version_id TEXT NOT NULL,
  fact_id TEXT NOT NULL,
  PRIMARY KEY (user_id, version_id, fact_id),
  FOREIGN KEY (user_id, version_id) REFERENCES document_versions(user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, fact_id) REFERENCES career_facts(user_id, id) ON DELETE CASCADE
);

-- Append-only: a stored version is never edited. A change is a new version with the next seq.
CREATE TRIGGER document_versions_append_only BEFORE UPDATE ON document_versions
BEGIN
  SELECT RAISE(ABORT, 'document versions are append-only');
END;

-- Deleting a cited fact removes the version that quoted it, so deleted private text does not
-- survive in a document. Replacing a version never happens (append-only), so this fires only on
-- a real deletion of a fact.
CREATE TRIGGER document_version_fact_removed AFTER DELETE ON document_version_facts
BEGIN
  DELETE FROM document_versions WHERE user_id = OLD.user_id AND id = OLD.version_id;
END;
