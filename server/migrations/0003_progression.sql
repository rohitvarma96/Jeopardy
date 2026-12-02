-- Phase 6: the server owns progression (profiles, inventory, match history, rewards, capsules).

-- What a finished match's history shows beyond the 0001 columns.
ALTER TABLE matches ADD COLUMN starting_hp INTEGER;
-- The tiebreak that settled a decision ('hp', 'correct' or 'speed').
ALTER TABLE matches ADD COLUMN decided_by TEXT;
CREATE INDEX matches_ended ON matches(ended_at);

-- The level before and after a grant, so a result can show a level-up.
ALTER TABLE reward_ledger ADD COLUMN level_before INTEGER NOT NULL DEFAULT 1;
ALTER TABLE reward_ledger ADD COLUMN level_after INTEGER NOT NULL DEFAULT 1;

-- Written by the one request that opens a capsule; the reveal's other writes check for it, so a
-- capsule opened twice at once still grants its item or shards once.
ALTER TABLE capsules ADD COLUMN open_token TEXT;
CREATE INDEX capsules_user ON capsules(user_id, opened_at);
