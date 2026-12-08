CREATE TABLE growth_scope (
  user_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  selected INTEGER NOT NULL CHECK(selected IN (0,1)),
  labels TEXT NOT NULL CHECK(json_valid(labels) AND json_type(labels)='array'
    AND json_array_length(labels) <= 120),
  PRIMARY KEY (user_id, job_id),
  FOREIGN KEY (user_id, job_id) REFERENCES opportunities(user_id, id) ON DELETE CASCADE
);

CREATE TABLE learning_tasks (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  quote TEXT NOT NULL CHECK(length(quote) BETWEEN 1 AND 2000),
  skill TEXT NOT NULL CHECK(skill IN ('german','english','sql','python','excel')),
  content TEXT NOT NULL CHECK(json_valid(content) AND json_type(content)='object'
    AND length(content) <= 32000),
  PRIMARY KEY (user_id, id),
  UNIQUE (user_id, job_id, quote, skill),
  FOREIGN KEY (user_id, job_id) REFERENCES opportunities(user_id, id) ON DELETE CASCADE
);
