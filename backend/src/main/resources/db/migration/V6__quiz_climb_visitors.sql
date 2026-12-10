-- Visitors climb too: their runs belong to no account, are known only by their id, never count
-- among the best, and are cleared after a day.
ALTER TABLE quiz_runs ALTER COLUMN user_id DROP NOT NULL;
CREATE INDEX idx_quiz_runs_visitors ON quiz_runs(created_at) WHERE user_id IS NULL;
