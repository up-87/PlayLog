-- ================================================================================================
-- Quiz Fight: a duel of two legs, five timed questions each, the players taking turns. Each
-- language has categories and questions of its own; none is a translation of another.
-- ================================================================================================
CREATE TABLE quiz_categories (
    id UUID PRIMARY KEY,
    language VARCHAR(3) NOT NULL,
    -- Stable within its language, e.g. for the bundled questions to find it again.
    slug VARCHAR(40) NOT NULL,
    name VARCHAR(60) NOT NULL,
    icon VARCHAR(16) NOT NULL DEFAULT '❓',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT uq_quiz_category UNIQUE (language, slug),
    CONSTRAINT chk_quiz_category_language CHECK (language ~ '^[a-z]{2,3}$'),
    CONSTRAINT chk_quiz_category_slug CHECK (slug ~ '^[a-z0-9-]{1,40}$')
);

-- A question with one right answer and three wrong ones, shown in a new order to each player.
-- PENDING: suggested by a player, until the team takes it; RETIRED: no longer asked.
CREATE TABLE quiz_questions (
    id UUID PRIMARY KEY,
    category_id UUID NOT NULL REFERENCES quiz_categories(id) ON DELETE CASCADE,
    question VARCHAR(300) NOT NULL,
    correct VARCHAR(120) NOT NULL,
    wrong1 VARCHAR(120) NOT NULL,
    wrong2 VARCHAR(120) NOT NULL,
    wrong3 VARCHAR(120) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
    -- The bundled questions' own key, so a new release adds its new ones and leaves the rest.
    bundle_key VARCHAR(80) UNIQUE,
    author_id UUID REFERENCES users(id) ON DELETE SET NULL,
    -- How often it was answered, and how often right: how hard it is.
    asked INTEGER NOT NULL DEFAULT 0,
    answered_right INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT chk_quiz_question_status CHECK (status IN ('ACTIVE', 'PENDING', 'RETIRED'))
);

CREATE INDEX idx_quiz_questions_category ON quiz_questions(category_id, status);

-- Each account's rating, from 1200 on, and how many duels it finished.
ALTER TABLE users ADD COLUMN quiz_rating INTEGER NOT NULL DEFAULT 1200;
ALTER TABLE users ADD COLUMN quiz_duels INTEGER NOT NULL DEFAULT 0;
-- Whether it is told of its turn and of results by email too, not only in the app.
ALTER TABLE users ADD COLUMN quiz_mail BOOLEAN NOT NULL DEFAULT FALSE;

-- A duel: the first player plays leg one; the second plays it too and then leg two; the first ends
-- with leg two. A duel against a stranger has no second player until someone is matched to it.
-- [turn] is whose move it is (1 or 2), none once it is over.
CREATE TABLE quiz_duels (
    id UUID PRIMARY KEY,
    language VARCHAR(3) NOT NULL,
    first_id UUID REFERENCES users(id) ON DELETE SET NULL,
    second_id UUID REFERENCES users(id) ON DELETE SET NULL,
    -- Asked for by name, rather than matched.
    invited BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(16) NOT NULL,
    turn SMALLINT,
    -- The first player's rating when the duel began, to match a stranger of about the same.
    first_rating INTEGER NOT NULL,
    -- Who won: 1 or 2; none for a draw, or while it lasts.
    winner SMALLINT,
    -- What the ratings changed by.
    first_change INTEGER,
    second_change INTEGER,
    -- Ended by giving up or by waiting too long.
    forfeited BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    -- When the turn last passed: a turn waits at most a few days.
    moved_at TIMESTAMP WITH TIME ZONE NOT NULL,
    finished_at TIMESTAMP WITH TIME ZONE,
    CONSTRAINT chk_quiz_duel_status CHECK (status IN ('OPEN', 'ACTIVE', 'FINISHED', 'DECLINED')),
    CONSTRAINT chk_quiz_duel_turn CHECK (turn IN (1, 2)),
    CONSTRAINT chk_quiz_duel_winner CHECK (winner IN (1, 2))
);

CREATE INDEX idx_quiz_duels_first ON quiz_duels(first_id, status);
CREATE INDEX idx_quiz_duels_second ON quiz_duels(second_id, status);
CREATE INDEX idx_quiz_duels_open ON quiz_duels(language, status, first_rating);

-- A leg: the four categories its chooser was offered, the one taken, and its five questions.
CREATE TABLE quiz_legs (
    duel_id UUID NOT NULL REFERENCES quiz_duels(id) ON DELETE CASCADE,
    leg SMALLINT NOT NULL,
    -- The ids of the offered categories, comma separated.
    offered VARCHAR(200) NOT NULL,
    category_id UUID REFERENCES quiz_categories(id) ON DELETE SET NULL,
    -- The ids of its questions in order, comma separated; set once the category is chosen.
    questions VARCHAR(200),
    PRIMARY KEY (duel_id, leg),
    CONSTRAINT chk_quiz_leg_number CHECK (leg IN (1, 2))
);

-- A question put to a player: when it was shown, in which order its answers were, and what came of
-- it. [answer] is 0 for the right one, 1 to 3 for a wrong one, none when the time ran out.
CREATE TABLE quiz_answers (
    duel_id UUID NOT NULL REFERENCES quiz_duels(id) ON DELETE CASCADE,
    leg SMALLINT NOT NULL,
    slot SMALLINT NOT NULL,
    player SMALLINT NOT NULL,
    question_id UUID REFERENCES quiz_questions(id) ON DELETE SET NULL,
    -- The answers as shown, e.g. 2013: the right one third.
    shown_order VARCHAR(4) NOT NULL,
    shown_at TIMESTAMP WITH TIME ZONE NOT NULL,
    answer SMALLINT,
    answered_at TIMESTAMP WITH TIME ZONE,
    millis INTEGER,
    PRIMARY KEY (duel_id, leg, slot, player),
    CONSTRAINT chk_quiz_answer_player CHECK (player IN (1, 2)),
    CONSTRAINT chk_quiz_answer_answer CHECK (answer BETWEEN 0 AND 3)
);

ALTER TABLE notifications DROP CONSTRAINT chk_notification_type;
ALTER TABLE notifications DROP CONSTRAINT chk_notification_details;
ALTER TABLE notifications ADD CONSTRAINT chk_notification_type CHECK (type IN ('TERMS_WITHDRAWN', 'QUIZ_TURN', 'QUIZ_RESULT'));
-- A duel's notification names it and the opponent: <duel id> <name>.
ALTER TABLE notifications ADD CONSTRAINT chk_notification_details CHECK (
    (type = 'TERMS_WITHDRAWN' AND subject ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
    OR (type IN ('QUIZ_TURN', 'QUIZ_RESULT') AND subject IS NOT NULL)
);
