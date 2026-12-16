-- Question bank (docs/GAME_SCORING_AND_LEVELLING.md). Bank levels 1-50 replace easy/medium/hard,
-- and each player's seen questions are kept so online matches avoid repeats. `questions` and
-- `question_reports` were never filled (0001 left them for this phase), so they are recreated.

DROP TABLE question_reports;
DROP TABLE questions;

-- Filled by scripts/question-bank.mjs (npm run questions:import:* in server/). Rows are never
-- deleted: an import upserts by id and deactivates what it no longer contains (`batch` differs).
CREATE TABLE questions (
  id TEXT PRIMARY KEY,                -- the bank's id, e.g. SCI-L001-Q001
  category_id TEXT NOT NULL,
  level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 50),
  prompt TEXT NOT NULL,
  answer TEXT NOT NULL,
  incorrect TEXT NOT NULL,            -- JSON array of the 3 wrong options
  source TEXT NOT NULL,               -- 'bank-v2' or 'sample'
  batch TEXT NOT NULL,                -- the import that last wrote the row
  version INTEGER NOT NULL DEFAULT 1, -- +1 whenever an import changes the wording
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at INTEGER NOT NULL
);
CREATE INDEX questions_pick ON questions(category_id, active, level);

CREATE TABLE question_reports (
  id TEXT PRIMARY KEY,
  question_id TEXT NOT NULL REFERENCES questions(id),
  user_id TEXT REFERENCES users(id),
  reason TEXT NOT NULL,
  note TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX question_reports_question ON question_reports(question_id);

-- Every question a player was shown in an online match. A match skips questions either player has
-- seen while unseen ones fit; once a category runs out, the longest-ago seen come back first.
CREATE TABLE question_seen (
  user_id TEXT NOT NULL REFERENCES users(id),
  question_id TEXT NOT NULL,
  seen_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, question_id)
);
