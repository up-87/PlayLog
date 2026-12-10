-- ================================================================================================
-- What each account played: one row a game, from its start to its end or until it was left. The
-- id is made by the device it was played on, so a game sent twice, e.g. after playing offline, is
-- kept once. Only the account sees its own games.
-- ================================================================================================
CREATE TABLE play_sessions (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    -- The game's id in the frontend's registry, e.g. sudoku; never renamed.
    game VARCHAR(32) NOT NULL,
    difficulty VARCHAR(8) NOT NULL,
    -- The seed the game was dealt by: with game and level, it deals the same game again.
    seed VARCHAR(16) NOT NULL,
    -- The language of a game with words, which deals its word with the seed.
    language VARCHAR(3),
    started_at TIMESTAMP WITH TIME ZONE NOT NULL,
    ended_at TIMESTAMP WITH TIME ZONE NOT NULL,
    -- The time actually played, without pauses.
    seconds INTEGER NOT NULL,
    outcome VARCHAR(16) NOT NULL,
    -- The game's own count: the runner's distance, the tries a puzzle took.
    score INTEGER,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT chk_play_session_game CHECK (game ~ '^[a-z0-9-]{1,32}$'),
    CONSTRAINT chk_play_session_level CHECK (difficulty IN ('easy', 'medium', 'hard')),
    CONSTRAINT chk_play_session_seed CHECK (seed ~ '^[A-Z0-9]{4,16}$'),
    CONSTRAINT chk_play_session_language CHECK (language IS NULL OR language ~ '^[a-z]{2,3}$'),
    CONSTRAINT chk_play_session_seconds CHECK (seconds BETWEEN 0 AND 86400),
    CONSTRAINT chk_play_session_outcome CHECK (outcome IN ('WON', 'LOST', 'DONE', 'ABANDONED')),
    CONSTRAINT chk_play_session_times CHECK (ended_at >= started_at)
);

CREATE INDEX idx_play_sessions_user_ended ON play_sessions(user_id, ended_at DESC);
