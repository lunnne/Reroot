-- Durable connection reviews (issue #41). Scope approved by the owner for LOCAL and TEST databases
-- only; it does not authorize a remote or production migration. Three owner-scoped tables with
-- composite keys; nothing here changes an existing table or row, and 0009 and 0010 are untouched.
--
-- Only the owner's DECISION about a proposed connection is stored. Proposals are recomputed from
-- the owner's current records on every read and every write, and a stored decision is trusted
-- only while it still validates against those records (see src/shared/connections.ts).

CREATE TABLE connection_reviews (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Server-issued. The logical identity is (user_id, key): the same proposal updated in place.
  id TEXT NOT NULL,
  key TEXT NOT NULL CHECK(length(key) BETWEEN 1 AND 80),
  version TEXT NOT NULL CHECK(length(version) BETWEEN 1 AND 40),
  decision TEXT NOT NULL CHECK(decision IN ('confirmed','corrected','rejected')),
  -- Who wrote the stored text. 'owner' only for a corrected decision; a proposal is never 'owner'.
  origin TEXT NOT NULL CHECK(origin IN ('rule','model','owner')),
  proposed_origin TEXT NOT NULL CHECK(proposed_origin IN ('rule','model')),
  target_kind TEXT NOT NULL CHECK(target_kind IN ('job','family')),
  family_id TEXT,
  skill_key TEXT NOT NULL CHECK(length(skill_key) BETWEEN 1 AND 40),
  relation TEXT NOT NULL CHECK(relation IN ('direct','transferable','adjacent','gap','unknown')),
  strength TEXT CHECK(strength IS NULL OR strength IN ('strong','moderate','weak')),
  profile_key TEXT NOT NULL CHECK(length(profile_key) <= 64),
  profile_revision INTEGER NOT NULL CHECK(profile_revision >= 0),
  -- The owner's final version and the proposal it came from (lineage). Bounded, validated JSON.
  content TEXT NOT NULL CHECK(json_valid(content) AND json_type(content)='object' AND length(content) <= 120000),
  proposal TEXT NOT NULL CHECK(json_valid(proposal) AND json_type(proposal)='object' AND length(proposal) <= 120000),
  created_revision INTEGER NOT NULL CHECK(created_revision > 0),
  updated_revision INTEGER NOT NULL CHECK(updated_revision >= created_revision),
  created_at TEXT NOT NULL CHECK(length(created_at) <= 40),
  PRIMARY KEY (user_id, id),
  UNIQUE (user_id, key),
  CHECK (target_kind = 'job' OR family_id IS NOT NULL),
  CHECK ((decision = 'corrected') = (origin = 'owner')),
  CHECK ((relation IN ('direct','transferable','adjacent')) = (strength IS NOT NULL)),
  FOREIGN KEY (user_id, family_id) REFERENCES market_role_families(user_id, id) ON DELETE CASCADE
);

-- The confirmed facts a connection cites (at most six, enforced by the server). Removing a cited
-- fact removes the connection that quotes it, so no text of a deleted fact stays behind.
CREATE TABLE connection_facts (
  user_id TEXT NOT NULL,
  connection_id TEXT NOT NULL,
  fact_id TEXT NOT NULL,
  PRIMARY KEY (user_id, connection_id, fact_id),
  FOREIGN KEY (user_id, connection_id) REFERENCES connection_reviews(user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, fact_id) REFERENCES career_facts(user_id, id) ON DELETE CASCADE
);

-- The exact stored job lines a connection targets: one for a job target, up to 24 observations
-- for a family target. Removing any referenced job removes the connection.
CREATE TABLE connection_targets (
  user_id TEXT NOT NULL,
  connection_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  quote TEXT NOT NULL CHECK(length(quote) BETWEEN 1 AND 2000),
  PRIMARY KEY (user_id, connection_id, job_id, quote),
  FOREIGN KEY (user_id, connection_id) REFERENCES connection_reviews(user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, job_id) REFERENCES opportunities(user_id, id) ON DELETE CASCADE
);

-- A cascade from a deleted fact or job removes only the link row. These triggers then remove the
-- review itself. Replacing a review deletes it first, which cascades to its links, so the triggers
-- find nothing left to delete.
CREATE TRIGGER connection_fact_link_removed AFTER DELETE ON connection_facts
BEGIN
  DELETE FROM connection_reviews WHERE user_id = OLD.user_id AND id = OLD.connection_id;
END;
CREATE TRIGGER connection_target_link_removed AFTER DELETE ON connection_targets
BEGIN
  DELETE FROM connection_reviews WHERE user_id = OLD.user_id AND id = OLD.connection_id;
END;
