-- 096 (ADR-0044 "Bổ sung 096"): lô log nháp lên Jira của Worklog Assistant (context Worklog). Không sửa migration cũ.
-- `worklog_log_batch`: chỉ số đếm của một lô (số đo G2/G3), không nội dung. `worklog_logged_entry`: mỗi dòng đã log (cặp nháp AI → bản đã log
-- cho 099; giữ worklog id cho sửa/xoá sau MVP). Riêng tư: không route nào đọc. Giữ vô hạn; xoá tài khoản/gỡ liên kết không xoá. AUTOINCREMENT để
-- id không dùng lại. Không khoá ngoại sang user_account (như 0020–0025). Thời gian ISO UTC từ Clock.
CREATE TABLE worklog_log_batch (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_user_id INTEGER NOT NULL CHECK (owner_user_id > 0),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  lines INTEGER NOT NULL DEFAULT 0 CHECK (lines >= 0),
  logged INTEGER NOT NULL DEFAULT 0 CHECK (logged >= 0),
  failed INTEGER NOT NULL DEFAULT 0 CHECK (failed >= 0),
  uncertain INTEGER NOT NULL DEFAULT 0 CHECK (uncertain >= 0),
  not_attempted INTEGER NOT NULL DEFAULT 0 CHECK (not_attempted >= 0),
  stopped TEXT CHECK (stopped IS NULL OR stopped IN ('unauthorized', 'unreachable', 'uncertain', 'deadline', 'storage')),
  verify_warnings INTEGER NOT NULL DEFAULT 0 CHECK (verify_warnings >= 0),
  ai_lines INTEGER NOT NULL DEFAULT 0 CHECK (ai_lines >= 0),
  kept_ticket INTEGER NOT NULL DEFAULT 0 CHECK (kept_ticket >= 0),
  g2_seconds INTEGER CHECK (g2_seconds IS NULL OR g2_seconds >= 0)
) STRICT;

CREATE TABLE worklog_logged_entry (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_user_id INTEGER NOT NULL CHECK (owner_user_id > 0),
  batch_id INTEGER NOT NULL REFERENCES worklog_log_batch(id),
  draft_entry_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  issue_key TEXT NOT NULL,
  jira_worklog_id TEXT NOT NULL,
  started TEXT NOT NULL,
  time_spent_seconds INTEGER NOT NULL CHECK (time_spent_seconds > 0),
  comment TEXT NOT NULL,
  work_ref TEXT,
  ticket_source TEXT CHECK (ticket_source IS NULL OR ticket_source IN ('rules', 'user', 'outside')),
  rule_set_id INTEGER,
  rule_version INTEGER,
  ai_origin TEXT,
  verify TEXT CHECK (verify IS NULL OR verify IN ('day', 'author', 'day,author')),
  logged_at TEXT NOT NULL
) STRICT;

CREATE INDEX worklog_logged_entry_by_time ON worklog_logged_entry(owner_user_id, logged_at);
CREATE INDEX worklog_logged_entry_by_worklog ON worklog_logged_entry(owner_user_id, jira_worklog_id);
