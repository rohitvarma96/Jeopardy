-- Phase 8: friend challenges (invite codes and direct challenges), blocks, and opting out of challenges.

-- One row per challenge. A code challenge has a 6-character code anyone can use once; a direct
-- challenge names its player (to_user) and has no code. Each challenge has its own Match room.
CREATE TABLE challenges (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE,
  from_user TEXT NOT NULL REFERENCES users(id),
  to_user TEXT REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled', 'expired')),
  match_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  responded_at INTEGER,
  accepted_by TEXT REFERENCES users(id)
);
CREATE INDEX challenges_to ON challenges(to_user, status, expires_at);
CREATE INDEX challenges_from ON challenges(from_user, status);

-- A blocked player cannot find, challenge or join the blocker (and the other way round).
CREATE TABLE blocks (
  user_id TEXT NOT NULL REFERENCES users(id),
  blocked_user_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, blocked_user_id)
);
CREATE INDEX blocks_blocked ON blocks(blocked_user_id);

-- "Allow challenges" (Settings): off hides the player from search and refuses direct challenges.
ALTER TABLE profiles ADD COLUMN allow_challenges INTEGER NOT NULL DEFAULT 1 CHECK (allow_challenges IN (0, 1));
