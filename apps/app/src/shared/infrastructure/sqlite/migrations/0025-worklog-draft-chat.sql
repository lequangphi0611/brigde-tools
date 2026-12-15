-- 095 (ADR-0046): nháp log work theo ngày và luồng chat soạn nháp của Worklog Assistant (context Worklog). Không sửa migration cũ.
-- Nháp thuộc (người, ngày) có phiên bản (ngày chưa có hàng = phiên bản 0); dòng nháp giữ tới khi người dùng xoá (không tự xoá), `ai_origin`
-- (JSON | NULL) là bản AI đề xuất cho 099/G3, không theo hạn chat. Tin chat cũ hơn 7 ngày bị xoá lười (application). AUTOINCREMENT để id
-- không dùng lại. Không khoá ngoại sang user_account (như 0020–0024). Thời gian ISO UTC từ Clock. Không ghi Jira.
CREATE TABLE worklog_draft_day (
  owner_user_id INTEGER NOT NULL CHECK (owner_user_id > 0),
  date TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (owner_user_id, date)
) STRICT, WITHOUT ROWID;

CREATE TABLE worklog_draft_entry (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_user_id INTEGER NOT NULL CHECK (owner_user_id > 0),
  date TEXT NOT NULL,
  position INTEGER NOT NULL CHECK (position >= 0),
  log_ticket TEXT,
  work_ref TEXT,
  duration_minutes INTEGER CHECK (duration_minutes IS NULL OR (duration_minutes BETWEEN 1 AND 1440)),
  description TEXT NOT NULL,
  ticket_source TEXT CHECK (ticket_source IS NULL OR ticket_source IN ('rules', 'user', 'outside')),
  ai_origin TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX worklog_draft_entry_by_day ON worklog_draft_entry(owner_user_id, date, position);

CREATE TABLE worklog_chat_thread (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_user_id INTEGER NOT NULL CHECK (owner_user_id > 0),
  created_at TEXT NOT NULL,
  closed_at TEXT
) STRICT;

-- Mỗi người tối đa một luồng mở (luồng hiện hành).
CREATE UNIQUE INDEX worklog_chat_thread_one_open ON worklog_chat_thread(owner_user_id) WHERE closed_at IS NULL;

CREATE TABLE worklog_chat_message (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  thread_id INTEGER NOT NULL REFERENCES worklog_chat_thread(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  text TEXT NOT NULL,
  payload TEXT,
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX worklog_chat_message_by_thread ON worklog_chat_message(thread_id, id);
CREATE INDEX worklog_chat_message_by_created ON worklog_chat_message(created_at);
