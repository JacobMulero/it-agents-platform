-- Add feedback columns to diagnostics table
ALTER TABLE diagnostics ADD COLUMN IF NOT EXISTS feedback BOOLEAN DEFAULT NULL;
ALTER TABLE diagnostics ADD COLUMN IF NOT EXISTS feedback_at TIMESTAMPTZ DEFAULT NULL;
ALTER TABLE diagnostics ADD COLUMN IF NOT EXISTS feedback_comment TEXT DEFAULT NULL;
