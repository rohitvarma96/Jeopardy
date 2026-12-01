-- Brain Brawlers: initial schema (online plan, Phase 4).
-- Times are Unix epoch milliseconds. IDs are UUIDs unless stated otherwise.

-- Accounts. Usernames are unique ignoring case. Deleted accounts are soft-deleted and anonymised.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  avatar_id TEXT NOT NULL DEFAULT 'initials',
  is_guest INTEGER NOT NULL DEFAULT 1 CHECK (is_guest IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  active_match_id TEXT
);

-- Sign-in identities: (provider, subject) -> user. A guest's subject is the SHA-256 of its install
-- secret (the raw secret is never stored). Google and Apple subjects are the ID token `sub`.
CREATE TABLE auth_identities (
  provider TEXT NOT NULL CHECK (provider IN ('guest', 'google', 'apple')),
  subject TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  email TEXT,
  display_name TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, subject)
);
CREATE INDEX auth_identities_user ON auth_identities(user_id);

-- Rotating refresh tokens, stored only as SHA-256 hashes. Rotation keeps the family; reusing a
-- rotated token revokes the whole family.
CREATE TABLE refresh_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  family_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  replaced_by TEXT
);
CREATE INDEX refresh_tokens_family ON refresh_tokens(family_id);
CREATE INDEX refresh_tokens_user ON refresh_tokens(user_id);

-- Progression (server-owned from Phase 6).
CREATE TABLE profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  level INTEGER NOT NULL DEFAULT 1,
  xp INTEGER NOT NULL DEFAULT 0,
  coins INTEGER NOT NULL DEFAULT 0,
  shards INTEGER NOT NULL DEFAULT 0,
  fighter_id TEXT NOT NULL,
  booster_ids TEXT NOT NULL, -- JSON array of 3 booster IDs
  updated_at INTEGER NOT NULL
);

-- Collectibles owned (fighters, boosters).
CREATE TABLE inventory (
  user_id TEXT NOT NULL REFERENCES users(id),
  item_id TEXT NOT NULL,
  acquired_at INTEGER NOT NULL,
  source TEXT,
  PRIMARY KEY (user_id, item_id)
);

CREATE TABLE seasons (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL
);

-- Glicko-2 rating per (user, season, queue).
CREATE TABLE ratings (
  user_id TEXT NOT NULL REFERENCES users(id),
  season_id TEXT NOT NULL REFERENCES seasons(id),
  queue TEXT NOT NULL,
  rating REAL NOT NULL DEFAULT 1500,
  rd REAL NOT NULL DEFAULT 350,
  volatility REAL NOT NULL DEFAULT 0.06,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, season_id, queue)
);
CREATE INDEX ratings_leaderboard ON ratings(season_id, queue, rating DESC);

-- One row per match.
CREATE TABLE matches (
  id TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  queue TEXT,
  season_id TEXT REFERENCES seasons(id),
  seed INTEGER NOT NULL,
  rules_version INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('waiting', 'draft', 'vs', 'battle', 'finished', 'aborted')),
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  ended_at INTEGER,
  end_reason TEXT,
  winner_seat TEXT CHECK (winner_seat IN ('player', 'opponent'))
);

-- Per-seat match record. Bots have no user (user_id NULL, is_bot 1); is_bot stays server-side.
CREATE TABLE match_players (
  match_id TEXT NOT NULL REFERENCES matches(id),
  seat TEXT NOT NULL CHECK (seat IN ('player', 'opponent')),
  user_id TEXT REFERENCES users(id),
  is_bot INTEGER NOT NULL DEFAULT 0 CHECK (is_bot IN (0, 1)),
  display_name TEXT NOT NULL,
  fighter_id TEXT NOT NULL,
  booster_ids TEXT NOT NULL,
  final_hp INTEGER,
  score INTEGER,
  stats TEXT, -- JSON
  rating_before REAL,
  rating_after REAL,
  PRIMARY KEY (match_id, seat)
);
CREATE INDEX match_players_user ON match_players(user_id);

-- Every grant, unique per (user, match, kind): a retried or doubled grant changes nothing.
CREATE TABLE reward_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  match_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  xp INTEGER NOT NULL DEFAULT 0,
  coins INTEGER NOT NULL DEFAULT 0,
  shards INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, match_id, kind)
);

CREATE TABLE capsules (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  match_id TEXT NOT NULL,
  collectible_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  opened_at INTEGER,
  duplicate INTEGER NOT NULL DEFAULT 0 CHECK (duplicate IN (0, 1)),
  shards INTEGER NOT NULL DEFAULT 0,
  UNIQUE (user_id, match_id)
);

-- Question bank (Phase 11 fills it).
CREATE TABLE questions (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  prompt TEXT NOT NULL,
  answer TEXT NOT NULL,
  incorrect TEXT NOT NULL, -- JSON array of 3 options
  source TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at INTEGER NOT NULL
);
CREATE INDEX questions_category ON questions(category_id, difficulty, active);

CREATE TABLE question_reports (
  id TEXT PRIMARY KEY,
  question_id TEXT NOT NULL REFERENCES questions(id),
  user_id TEXT REFERENCES users(id),
  reason TEXT NOT NULL,
  note TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX question_reports_question ON question_reports(question_id);
