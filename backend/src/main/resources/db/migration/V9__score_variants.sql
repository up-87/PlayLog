-- A game can be played in variants that keep high-score tables of their own within each level (Bumble
-- Hop with items or without). A game played in its plain form has none.
ALTER TABLE play_sessions ADD COLUMN variant VARCHAR(32);
ALTER TABLE play_sessions ADD CONSTRAINT chk_play_session_variant CHECK (variant IS NULL OR variant ~ '^[a-z][a-zA-Z0-9]{0,31}$');
