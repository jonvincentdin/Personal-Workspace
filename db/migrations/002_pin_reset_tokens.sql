-- 002_pin_reset_tokens.sql
-- Add PIN reset token columns to app_locks for email-link PIN reset flow

ALTER TABLE app_locks
  ADD COLUMN IF NOT EXISTS reset_token_hash TEXT,
  ADD COLUMN IF NOT EXISTS reset_token_expires_at TIMESTAMPTZ;
