-- Durable identity review and market memory (issue #34). Scope approved by the owner for local
-- and test databases only. Every table is owner-scoped with user_id first and composite keys.
-- Nothing here changes an existing table or row.

-- One reviewed identity item. The owner's decision is stored with the exact source reference and
-- quote. A confirmed or corrected review points to the fact it created and is removed with it.
-- A rejection keeps no fact. status 'unknown' can only ever be a rejection (a skipped question).
CREATE TABLE identity_reviews (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('observed','interpretation','aspiration','unknown')),
  decision TEXT NOT NULL CHECK(decision IN ('confirmed','corrected','rejected')),
  source_type TEXT NOT NULL CHECK(source_type IN ('fact','turn')),
  source_id TEXT NOT NULL CHECK(length(source_id) BETWEEN 1 AND 64),
  -- The proposed skill key, or 'dimension:<name>' for an unknown item. Empty when none.
  slot TEXT NOT NULL CHECK(length(slot) <= 60),
  quote TEXT NOT NULL CHECK(length(quote) <= 400),
  -- SHA-256 of the source text when the decision was made. A different hash means the evidence
  -- changed, so an old rejection no longer hides a proposal.
  source_hash TEXT NOT NULL CHECK(length(source_hash) = 64),
  fact_id TEXT,
  version TEXT NOT NULL CHECK(length(version) BETWEEN 1 AND 40),
  profile_key TEXT NOT NULL CHECK(length(profile_key) <= 64),
  profile_revision INTEGER NOT NULL CHECK(profile_revision >= 0),
  content TEXT NOT NULL CHECK(json_valid(content) AND json_type(content)='object' AND length(content) <= 8000),
  created_revision INTEGER NOT NULL CHECK(created_revision > 0),
  created_at TEXT NOT NULL CHECK(length(created_at) <= 40),
  PRIMARY KEY (user_id, id),
  UNIQUE (user_id, status, source_type, source_id, slot, quote),
  CHECK ((decision = 'rejected' AND fact_id IS NULL) OR (decision <> 'rejected' AND fact_id IS NOT NULL)),
  CHECK (status <> 'unknown' OR decision = 'rejected'),
  FOREIGN KEY (user_id, fact_id) REFERENCES career_facts(user_id, id) ON DELETE CASCADE
);
-- Removing a fact also removes every review that cites it as its source, so no quote of a deleted
-- fact stays behind. Reviews that only cite a turn survive: the turn is the owner's own answer.
CREATE TRIGGER identity_review_source_fact_removed AFTER DELETE ON career_facts
BEGIN
  DELETE FROM identity_reviews
  WHERE user_id = OLD.user_id AND source_type = 'fact' AND source_id = OLD.id;
END;

CREATE TABLE market_role_families (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL COLLATE NOCASE CHECK(length(trim(name)) BETWEEN 1 AND 80),
  relation TEXT NOT NULL CHECK(relation IN ('current','target','adjacent','exploratory')),
  concept_keys TEXT NOT NULL CHECK(json_valid(concept_keys) AND json_type(concept_keys)='array'
    AND json_array_length(concept_keys) <= 12 AND length(concept_keys) <= 600),
  created_revision INTEGER NOT NULL CHECK(created_revision > 0),
  updated_revision INTEGER NOT NULL CHECK(updated_revision >= created_revision),
  PRIMARY KEY (user_id, id),
  UNIQUE (user_id, name)
);

CREATE TABLE market_terms (
  user_id TEXT NOT NULL,
  family_id TEXT NOT NULL,
  term_key TEXT NOT NULL CHECK(length(term_key) BETWEEN 1 AND 40),
  text TEXT NOT NULL CHECK(length(text) BETWEEN 1 AND 40),
  language TEXT NOT NULL CHECK(language IN ('de','en','ko','other')),
  origin TEXT NOT NULL CHECK(origin IN ('owner','rule','model','fixture')),
  confirmed INTEGER NOT NULL CHECK(confirmed IN (0,1)),
  -- A term from a model or a fixture is never confirmed without the owner taking it over.
  CHECK (confirmed = 0 OR origin IN ('owner','rule')),
  PRIMARY KEY (user_id, family_id, term_key),
  FOREIGN KEY (user_id, family_id) REFERENCES market_role_families(user_id, id) ON DELETE CASCADE
);

CREATE TABLE market_sample_jobs (
  user_id TEXT NOT NULL,
  family_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  PRIMARY KEY (user_id, family_id, job_id),
  FOREIGN KEY (user_id, family_id) REFERENCES market_role_families(user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, job_id) REFERENCES opportunities(user_id, id) ON DELETE CASCADE
);

-- The owner's label for one stored requirement line. The line itself stays in the job; only the
-- quote is repeated so the label can be shown and checked. A computed count is never stored.
CREATE TABLE market_observations (
  user_id TEXT NOT NULL,
  family_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  quote TEXT NOT NULL CHECK(length(quote) BETWEEN 1 AND 2000),
  kind TEXT NOT NULL CHECK(kind IN ('mandatory','preferred','responsibility','unclear')),
  category TEXT NOT NULL CHECK(category IN ('skill','credential','condition','unclear')),
  skill_key TEXT NOT NULL CHECK(length(skill_key) <= 40 AND (skill_key = '' OR category = 'skill')),
  skill_label TEXT NOT NULL CHECK(length(skill_label) <= 80 AND (skill_key <> '' OR skill_label = '')),
  origin TEXT NOT NULL CHECK(origin IN ('owner','rule','model','fixture')),
  confirmed INTEGER NOT NULL CHECK(confirmed IN (0,1)),
  ignored INTEGER NOT NULL CHECK(ignored IN (0,1)),
  -- The job's review revision when this label was saved. A different value means stale.
  job_review_revision INTEGER NOT NULL CHECK(job_review_revision >= 0),
  updated_revision INTEGER NOT NULL CHECK(updated_revision > 0),
  CHECK (confirmed = 0 OR origin IN ('owner','rule')),
  CHECK (ignored = 0 OR (confirmed = 1 AND origin = 'owner' AND skill_key = '')),
  PRIMARY KEY (user_id, family_id, job_id, quote),
  FOREIGN KEY (user_id, family_id) REFERENCES market_role_families(user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, job_id) REFERENCES opportunities(user_id, id) ON DELETE CASCADE
);
