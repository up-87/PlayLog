-- ================================================================================================
-- Games of two by correspondence: two accounts play a board game over days, each moving when they
-- like. The server keeps the game's seed and its moves; the browsers replay them by the game's own
-- rules, so the server needs none. The host has seat 0; the guest seat 1 once someone takes it: the
-- one named at the start, or whoever signed in opens the link first.
-- ================================================================================================
CREATE TABLE correspondence_matches (
    id UUID PRIMARY KEY,
    game VARCHAR(20) NOT NULL,
    seed VARCHAR(40) NOT NULL,
    host_id UUID REFERENCES users(id) ON DELETE SET NULL,
    guest_id UUID REFERENCES users(id) ON DELETE SET NULL,
    -- Asked for by name, rather than by link.
    invited BOOLEAN NOT NULL DEFAULT FALSE,
    -- OPEN: waiting for someone to take the link; ACTIVE; FINISHED; DECLINED: the one named would not play.
    status VARCHAR(16) NOT NULL,
    -- The moves so far, as a JSON array of { seat, action, at }, and how many.
    moves TEXT NOT NULL DEFAULT '[]',
    ply INTEGER NOT NULL DEFAULT 0,
    -- The seats the game waits for now, e.g. '1' or '0,1' (Sea Battle's ships), as the browsers tell it.
    waiting VARCHAR(8) NOT NULL DEFAULT '',
    -- The seat that won once it is over; none for a draw.
    winner SMALLINT,
    -- Someone gave up: the seat that did.
    resigned SMALLINT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT chk_correspondence_game CHECK (game IN ('ttt', 'four', 'chess', 'fleet', 'checkers', 'reversi', 'mill', 'backgammon')),
    CONSTRAINT chk_correspondence_status CHECK (status IN ('OPEN', 'ACTIVE', 'FINISHED', 'DECLINED')),
    CONSTRAINT chk_correspondence_waiting CHECK (waiting IN ('', '0', '1', '0,1')),
    CONSTRAINT chk_correspondence_winner CHECK (winner IS NULL OR winner IN (0, 1)),
    CONSTRAINT chk_correspondence_resigned CHECK (resigned IS NULL OR resigned IN (0, 1))
);

CREATE INDEX idx_correspondence_host ON correspondence_matches(host_id, updated_at);
CREATE INDEX idx_correspondence_guest ON correspondence_matches(guest_id, updated_at);

-- Turns and results of these games come to the bell too: <match id> <game> <opponent>, or
-- <match id> <WON|LOST|DRAW|DECLINED> <game> <opponent> once it ended.
ALTER TABLE notifications DROP CONSTRAINT chk_notification_type;
ALTER TABLE notifications DROP CONSTRAINT chk_notification_details;
ALTER TABLE notifications ADD CONSTRAINT chk_notification_type CHECK (type IN ('TERMS_WITHDRAWN', 'QUIZ_TURN', 'QUIZ_RESULT', 'MATCH_TURN', 'MATCH_RESULT'));
ALTER TABLE notifications ADD CONSTRAINT chk_notification_details CHECK (
    (type = 'TERMS_WITHDRAWN' AND subject ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
    OR (type IN ('QUIZ_TURN', 'QUIZ_RESULT', 'MATCH_TURN', 'MATCH_RESULT') AND subject IS NOT NULL)
);
