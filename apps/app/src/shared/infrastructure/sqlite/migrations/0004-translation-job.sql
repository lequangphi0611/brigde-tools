-- Hàng đợi dịch bền (006, ADR-0012). Thời gian là ISO UTC lấy từ Clock.
CREATE TABLE job (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL,
  issue_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'failed')),
  priority INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  next_attempt_at TEXT,                -- NULL = chạy được ngay
  last_error TEXT,                     -- mã TranslationFailureReason hoặc 'internal'; không lưu message
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  started_at TEXT
) STRICT;

-- Mỗi issue tối đa một job đang chờ hoặc lỗi, và một job đang dịch.
CREATE UNIQUE INDEX job_issue_waiting ON job (issue_id) WHERE status IN ('queued', 'failed');
CREATE UNIQUE INDEX job_issue_running ON job (issue_id) WHERE status = 'running';
CREATE INDEX job_pick ON job (status, priority, created_at);

CREATE TABLE job_content (
  job_id INTEGER NOT NULL REFERENCES job (id) ON DELETE CASCADE,
  content_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('new_issue', 'new_comment', 'edited')),
  PRIMARY KEY (job_id, content_id)
) STRICT;

-- Bản dịch hiện hành của từng Content; 008 so source_hash với Content.hash để biết đã cũ chưa.
CREATE TABLE content_translation (
  content_id TEXT NOT NULL PRIMARY KEY,
  issue_id TEXT NOT NULL,
  source_hash TEXT NOT NULL,           -- sha256 của text gốc đã gửi dịch
  text TEXT NOT NULL,                  -- bản dịch nguyên văn
  model TEXT,                          -- NULL nếu không gọi engine
  translated_at TEXT NOT NULL
) STRICT;
CREATE INDEX content_translation_issue_id ON content_translation (issue_id);
