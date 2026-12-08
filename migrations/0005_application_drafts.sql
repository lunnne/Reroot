-- Keep profile edit revisions monotonic even if a fact is edited back to its old text.
ALTER TABLE journal_changes ADD COLUMN profile_edit INTEGER NOT NULL DEFAULT 0
  CHECK(profile_edit IN (0, 1));
CREATE INDEX journal_profile_edits ON journal_changes(user_id, revision) WHERE profile_edit=1;

CREATE TABLE application_drafts (
  user_id TEXT NOT NULL,
  application_id TEXT NOT NULL,
  language TEXT NOT NULL CHECK(language IN ('de','en')),
  document_type TEXT NOT NULL CHECK(document_type IN ('cv','letter')),
  content TEXT NOT NULL CHECK(length(content) BETWEEN 1 AND 16000),
  evidence_ids TEXT NOT NULL CHECK(json_valid(evidence_ids) AND json_type(evidence_ids)='array'
    AND json_array_length(evidence_ids) <= 6),
  status TEXT NOT NULL CHECK(status IN ('draft','reviewed')),
  version TEXT NOT NULL CHECK(length(version) BETWEEN 1 AND 40),
  profile_key TEXT NOT NULL CHECK(length(profile_key)=64),
  profile_revision INTEGER NOT NULL CHECK(profile_revision >= 0),
  review_revision INTEGER NOT NULL CHECK(review_revision >= 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, application_id, language, document_type),
  FOREIGN KEY (user_id, application_id) REFERENCES applications(user_id, id) ON DELETE CASCADE
);
