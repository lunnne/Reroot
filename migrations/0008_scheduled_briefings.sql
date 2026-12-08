-- The shared active-run index covers both kinds. The existing manual kind/key
-- stays unchanged for old rows; a scheduled run is identified by its pinned day.
ALTER TABLE briefing_runs ADD COLUMN scheduled_day TEXT
  CHECK(scheduled_day IS NULL OR scheduled_day=local_day);
CREATE UNIQUE INDEX briefing_one_scheduled_day ON briefing_runs(user_id,scheduled_day)
  WHERE scheduled_day IS NOT NULL;

CREATE TABLE briefing_schedules (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
  local_time TEXT NOT NULL CHECK(local_time GLOB '[0-2][0-9]:[0-5][0-9]' AND local_time<'24:00'),
  discovery_enabled INTEGER NOT NULL CHECK(discovery_enabled IN (0,1)),
  terms TEXT NOT NULL CHECK(length(terms)<=512 AND json_valid(terms) AND json_type(terms)='array'
    AND json_array_length(terms) <= 4 AND (discovery_enabled=0 OR json_array_length(terms)>0)),
  location TEXT NOT NULL CHECK(length(location)<=80)
);
