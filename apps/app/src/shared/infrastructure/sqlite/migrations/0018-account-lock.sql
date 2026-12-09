-- 033 (ADR-0035): khoá tài khoản. NULL = không khoá. Thời gian ISO UTC từ Clock.
ALTER TABLE user_account ADD COLUMN locked_at TEXT;
