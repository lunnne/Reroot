-- Identity review evidence chain (issue #34 follow-up, PM review of PR #35). Scope is unchanged:
-- local and test databases only, the same five private tables, no new table or column.
-- A review of an interpretation now stores the cited fact IDs and per-fact fingerprints inside its
-- validated JSON `content` ({"evidence":[{"factId":...,"hash":...}]}). Removing ANY cited fact must
-- remove the review that names it, so no personal text of a deleted fact stays behind in a review.
-- The owner-confirmed fact a review created is an ordinary fact in the owner's own words: it is
-- never removed by this trigger, only by the owner (the review follows it through the existing FK).
-- Reviews written before this migration have no evidence list; none is invented for them.
DROP TRIGGER identity_review_source_fact_removed;
CREATE TRIGGER identity_review_fact_removed AFTER DELETE ON career_facts
BEGIN
  DELETE FROM identity_reviews
  WHERE user_id = OLD.user_id
    AND ((source_type = 'fact' AND source_id = OLD.id)
      OR EXISTS (
        SELECT 1 FROM json_each(identity_reviews.content, '$.evidence') AS e
        WHERE json_extract(e.value, '$.factId') = OLD.id
      ));
END;
