-- V0.4.x -> V0.5.0. Run in the same MySQL 8 database as game_user.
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
