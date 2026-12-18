-- V0.5.0. Run once in a dedicated MySQL 8 database before enabling storage.
-- The app account only needs SELECT, INSERT, UPDATE and DELETE on these tables.
CREATE TABLE IF NOT EXISTS game_user (
  user_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  nickname VARCHAR(16) NOT NULL,
  listed TINYINT UNSIGNED NOT NULL DEFAULT 0,
  wechat_listed TINYINT UNSIGNED NOT NULL DEFAULT 0,
  enabled_ms BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (user_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS game_match (
  match_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  finished_ms BIGINT UNSIGNED NOT NULL,
  doubles TINYINT UNSIGNED NOT NULL,
  target TINYINT UNSIGNED NOT NULL,
  venue TINYINT UNSIGNED NOT NULL,
  blue TINYINT UNSIGNED NOT NULL,
  orange TINYINT UNSIGNED NOT NULL,
  duration_sec INT UNSIGNED NOT NULL,
  best_rally INT UNSIGNED NOT NULL,
  bots TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (match_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS game_match_player (
  user_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  match_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  finished_ms BIGINT UNSIGNED NOT NULL,
  seat TINYINT UNSIGNED NOT NULL,
  shots INT UNSIGNED NOT NULL,
  smashes INT UNSIGNED NOT NULL,
  fastest SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (user_key,match_id),
  UNIQUE KEY game_one_seat (match_id,seat),
  KEY game_recent (user_key,finished_ms,match_id),
  CONSTRAINT game_player_fk FOREIGN KEY (user_key) REFERENCES game_user(user_key) ON DELETE CASCADE,
  CONSTRAINT game_match_fk FOREIGN KEY (match_id) REFERENCES game_match(match_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Both tables are private to the player. No changes to existing tables.
CREATE TABLE IF NOT EXISTS game_rank (
  user_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  doubles TINYINT UNSIGNED NOT NULL,
  points INT UNSIGNED NOT NULL DEFAULT 1000,
  games INT UNSIGNED NOT NULL DEFAULT 0,
  wins INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_key,doubles),
  CONSTRAINT game_rank_user_fk FOREIGN KEY (user_key) REFERENCES game_user(user_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS game_rank_event (
  match_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  doubles TINYINT UNSIGNED NOT NULL,
  finished_ms BIGINT UNSIGNED NOT NULL,
  points INT UNSIGNED NOT NULL,
  delta SMALLINT NOT NULL,
  reason ENUM('win','loss','quit','void','repeat') NOT NULL,
  PRIMARY KEY (match_id,user_key),
  KEY rank_recent (user_key,doubles,finished_ms,match_id),
  CONSTRAINT game_rank_event_fk FOREIGN KEY (user_key,doubles) REFERENCES game_rank(user_key,doubles) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
