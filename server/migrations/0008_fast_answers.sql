-- Correct answers given faster than a person could read the question (online plan, Phase 12): the
-- match room counts them per seat (src/match/room.ts, FAST_ANSWER_MS). Kept for review; nothing is
-- decided automatically. Players to look at:
--   SELECT user_id, SUM(fast_answers) AS fast, COUNT(*) AS matches FROM match_players
--   WHERE fast_answers > 0 GROUP BY user_id ORDER BY fast DESC;
ALTER TABLE match_players ADD COLUMN fast_answers INTEGER NOT NULL DEFAULT 0;
