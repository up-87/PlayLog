-- The settings PlayLog keeps in the browser for its games (a card game's rules, saved rule sets, the
-- bots, how a table shows), kept for a signed-in player too, so they follow to every device.
-- One row per setting: the browser's key and value, and when it was last changed on a device; the
-- later change wins. A setting taken away stays as a row without a value, so the removal wins too.
CREATE TABLE game_settings (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    setting_key VARCHAR(120) NOT NULL,
    setting_value TEXT,
    changed_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (user_id, setting_key),
    CONSTRAINT chk_game_setting_key CHECK (setting_key ~ '^playlog\.[A-Za-z0-9._-]{1,112}$'),
    CONSTRAINT chk_game_setting_value CHECK (setting_value IS NULL OR length(setting_value) <= 8000)
);
