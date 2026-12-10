-- ================================================================================================
-- Stages: boards built in a game's editor and saved under a title, for everyone signed in to play.
-- A code is saved once per game; whoever saved it first is its author. The team picks the best as
-- curated, and takes away what should not be there; everyone can rate a stage and report it.
-- ================================================================================================
CREATE TABLE stages (
    id UUID PRIMARY KEY,
    game VARCHAR(32) NOT NULL,
    -- The editor's code, which deals the board.
    code VARCHAR(16) NOT NULL,
    -- Kept when the account goes, without its name.
    author_id UUID REFERENCES users(id) ON DELETE SET NULL,
    title VARCHAR(60) NOT NULL,
    curated_at TIMESTAMP WITH TIME ZONE,
    curated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    -- Taken away by its author or the team: no longer listed, and the code cannot be saved again.
    removed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT uq_stage_code UNIQUE (game, code),
    CONSTRAINT chk_stage_game CHECK (game ~ '^[a-z0-9-]{1,32}$'),
    CONSTRAINT chk_stage_code CHECK (code ~ '^[A-Z0-9]{4,16}$'),
    CONSTRAINT chk_stage_title CHECK (length(trim(title)) BETWEEN 1 AND 60)
);

CREATE INDEX idx_stages_game_created ON stages(game, created_at DESC);

-- A thumb up or down: one an account and stage, changed or taken back at will.
CREATE TABLE stage_votes (
    stage_id UUID NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    up BOOLEAN NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (stage_id, user_id)
);

-- What someone found wrong with a stage, e.g. its title, until the team resolved or dismissed it.
CREATE TABLE stage_reports (
    id UUID PRIMARY KEY,
    stage_id UUID NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
    reporter_id UUID REFERENCES users(id) ON DELETE SET NULL,
    note VARCHAR(500) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'OPEN',
    handled_by UUID REFERENCES users(id) ON DELETE SET NULL,
    handled_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT chk_stage_report_status CHECK (status IN ('OPEN', 'RESOLVED', 'DISMISSED'))
);

CREATE INDEX idx_stage_reports_status ON stage_reports(status, created_at);

-- ================================================================================================
-- High scores: each account's best score of a game and level, from the games it logged. Whoever
-- does not want to be named there switches it off; the account then sees only its own.
-- ================================================================================================
ALTER TABLE users ADD COLUMN scores_public BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX idx_play_sessions_scores ON play_sessions(game, difficulty, score DESC) WHERE score IS NOT NULL;
