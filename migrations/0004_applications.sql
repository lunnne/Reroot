-- Private application tracker. One record per owner and job snapshot.
-- Status is owner-reported. It is independent of the job disposition.
CREATE TABLE applications (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('preparing','applied','interview','offer','rejected','withdrawn')),
  applied_on TEXT CHECK(applied_on IS NULL OR applied_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  due_on TEXT CHECK(due_on IS NULL OR due_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  next_action TEXT NOT NULL DEFAULT '' CHECK(length(next_action) <= 500),
  notes TEXT NOT NULL DEFAULT '' CHECK(length(notes) <= 2000),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id),
  UNIQUE (user_id, job_id),
  FOREIGN KEY (user_id, job_id) REFERENCES opportunities(user_id, id)
);
CREATE INDEX applications_owner_status ON applications(user_id, status);
CREATE INDEX applications_owner_due ON applications(user_id, due_on);
CREATE INDEX applications_owner_updated ON applications(user_id, updated_at);
