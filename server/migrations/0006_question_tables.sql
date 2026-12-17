-- Question tables, ready for real players (docs/GAME_SCORING_AND_LEVELLING.md, sections 5.4-5.5).
--
-- 1. question_seen, stored once instead of twice.
-- A table keyed by (user_id, question_id) normally keeps a hidden row id plus a separate index on
-- the key, which holds the same values again. WITHOUT ROWID makes the key the table itself: the
-- same lookups, about half the space. The rows are copied across.

CREATE TABLE question_seen_compact (
  user_id TEXT NOT NULL REFERENCES users(id),
  question_id TEXT NOT NULL,
  seen_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, question_id)
) WITHOUT ROWID;

INSERT INTO question_seen_compact (user_id, question_id, seen_at)
  SELECT user_id, question_id, seen_at FROM question_seen;

DROP TABLE question_seen;
ALTER TABLE question_seen_compact RENAME TO question_seen;

-- 2. Reports by player, newest last: the daily report limit counts them, and account deletion
--    detaches them (src/questions/reports.ts, src/account.ts).
CREATE INDEX question_reports_user ON question_reports(user_id, created_at);
