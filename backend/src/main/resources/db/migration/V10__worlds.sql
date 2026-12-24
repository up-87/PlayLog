-- The online worlds: Clover Cove's villages and Ashen Hunt's hunters, one save per player and game,
-- kept as the browser wrote it (JSON), so a village can be visited while its owner is away and a
-- hunter goes on from any device. Who is where right now is kept in memory alone, never here.
CREATE TABLE world_saves (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    game VARCHAR(16) NOT NULL,
    save_data TEXT NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (user_id, game),
    CONSTRAINT chk_world_save_game CHECK (game IN ('cove', 'ashen')),
    CONSTRAINT chk_world_save_size CHECK (length(save_data) <= 200000)
);

CREATE INDEX idx_world_saves_recent ON world_saves (game, updated_at DESC);

-- Notes visitors leave on a village's board for its owner to read.
CREATE TABLE world_notes (
    id UUID PRIMARY KEY,
    game VARCHAR(16) NOT NULL,
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    note VARCHAR(200) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT chk_world_note_game CHECK (game IN ('cove', 'ashen'))
);

CREATE INDEX idx_world_notes_owner ON world_notes (owner_id, game, created_at DESC);
