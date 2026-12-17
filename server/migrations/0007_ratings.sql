-- Skill rating, Glicko-2 (online plan, Phase 9; docs/GAME_SCORING_AND_LEVELLING.md, section 4).
-- `ratings` (0001) holds each player's current rating per (season, queue). Seasons start with
-- Ranked (Phase 10); until then every rating belongs to the open-ended pre-season.

INSERT OR IGNORE INTO seasons (id, name, starts_at, ends_at) VALUES ('preseason', 'Pre-season', 0, 253402300799000);

-- One row per rated player per match: the rating before and after. It is also the claim that makes
-- a retried match finish rate each player once (src/rating/ratings.ts).
CREATE TABLE rating_history (
  user_id TEXT NOT NULL REFERENCES users(id),
  match_id TEXT NOT NULL,
  season_id TEXT NOT NULL REFERENCES seasons(id),
  queue TEXT NOT NULL,
  rating_before REAL NOT NULL,
  rd_before REAL NOT NULL,
  volatility_before REAL NOT NULL,
  rating_after REAL NOT NULL,
  rd_after REAL NOT NULL,
  volatility_after REAL NOT NULL,
  score REAL NOT NULL,                -- 1 win, 0.5 draw, 0 loss (a forfeit is a loss)
  against_bot INTEGER NOT NULL CHECK (against_bot IN (0, 1)),
  claim TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, match_id)
) WITHOUT ROWID;
