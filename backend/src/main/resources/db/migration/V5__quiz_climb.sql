-- ================================================================================================
-- Quiz Fight alone, the climb: before each question the player picks one of two categories; the
-- questions get harder the longer the run lasts, by how often they were answered right. The first
-- wrong answer, or the time running out, ends the run; its score is the questions answered right.
-- ================================================================================================
CREATE TABLE quiz_runs (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    language VARCHAR(3) NOT NULL,
    score INTEGER NOT NULL DEFAULT 0,
    status VARCHAR(8) NOT NULL DEFAULT 'RUNNING',
    -- The two categories to choose from next, comma separated; empty while a question is open.
    offered VARCHAR(80) NOT NULL DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    ended_at TIMESTAMP WITH TIME ZONE,
    CONSTRAINT chk_quiz_run_status CHECK (status IN ('RUNNING', 'OVER'))
);

CREATE INDEX idx_quiz_runs_best ON quiz_runs(language, score DESC) WHERE status = 'OVER';
CREATE INDEX idx_quiz_runs_user ON quiz_runs(user_id, status);

-- A question of a run, as quiz_answers is for a duel.
CREATE TABLE quiz_run_answers (
    run_id UUID NOT NULL REFERENCES quiz_runs(id) ON DELETE CASCADE,
    step SMALLINT NOT NULL,
    question_id UUID REFERENCES quiz_questions(id) ON DELETE SET NULL,
    category_id UUID REFERENCES quiz_categories(id) ON DELETE SET NULL,
    shown_order VARCHAR(4) NOT NULL,
    shown_at TIMESTAMP WITH TIME ZONE NOT NULL,
    answer SMALLINT,
    answered_at TIMESTAMP WITH TIME ZONE,
    millis INTEGER,
    PRIMARY KEY (run_id, step),
    CONSTRAINT chk_quiz_run_answer CHECK (answer BETWEEN 0 AND 3)
);
