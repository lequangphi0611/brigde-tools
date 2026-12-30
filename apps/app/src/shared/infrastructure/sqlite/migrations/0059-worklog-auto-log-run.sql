-- 206 (ADR-0077, tool Worklog Assistant, context Worklog): tự log tới giờ hẹn và báo kết quả. Không sửa migration cũ. Không khoá ngoại sang
-- user_account (như 0020–0058). Thời gian ISO UTC từ Clock.
-- `uncertain`: đã gửi dòng này lên Jira mà không chắc Jira đã ghi chưa; cũng là ý định ghi, đặt ngay trước mỗi lần gửi (log tay lẫn tự log), nên app
-- tắt giữa chừng thì dòng tự thành chưa rõ. Dòng có từ trước: 0.
ALTER TABLE worklog_draft_entry ADD COLUMN uncertain INTEGER NOT NULL DEFAULT 0 CHECK (uncertain IN (0, 1));

-- Cách log của lô (lô có từ trước: log tay). `sending_entry_id`: dòng nháp đang gửi, hoặc gửi mà chưa rõ kết quả.
ALTER TABLE worklog_log_batch ADD COLUMN triggered_by TEXT NOT NULL DEFAULT 'manual' CHECK (triggered_by IN ('manual', 'scheduled'));
ALTER TABLE worklog_log_batch ADD COLUMN sending_entry_id INTEGER;

-- Mốc "đã xét giờ hẹn tới lúc nào" của từng người. NULL = chưa có mốc: giờ hẹn trước đó không log bù.
ALTER TABLE worklog_auto_log_schedule ADD COLUMN checked_until TEXT;

-- Một hàng cho mỗi (người, ngày nháp) đã tới giờ hẹn: khoá duy nhất chống xét hai lần. `outcome = 'skipped'`: đã xét, không báo gì.
CREATE TABLE worklog_auto_log_run (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL CHECK (user_id > 0),
  date TEXT NOT NULL,
  due_at TEXT NOT NULL,
  claimed_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('waiting', 'running', 'done')),
  first_tried_at TEXT,
  next_try_at TEXT,
  started_at TEXT,
  batch_id INTEGER REFERENCES worklog_log_batch(id),
  planned_lines INTEGER,
  finished_at TEXT,
  outcome TEXT CHECK (outcome IS NULL OR outcome IN ('logged', 'partial', 'uncertain', 'below_threshold', 'no_clean_line', 'empty_draft', 'missed', 'connection', 'jira_error', 'skipped')),
  stopped TEXT CHECK (stopped IS NULL OR stopped IN ('unauthorized', 'unreachable', 'uncertain', 'deadline', 'storage', 'interrupted')),
  logged_lines INTEGER NOT NULL DEFAULT 0 CHECK (logged_lines >= 0),
  logged_minutes INTEGER NOT NULL DEFAULT 0 CHECK (logged_minutes >= 0),
  left_lines INTEGER NOT NULL DEFAULT 0 CHECK (left_lines >= 0),
  uncertain_lines INTEGER NOT NULL DEFAULT 0 CHECK (uncertain_lines >= 0),
  check_lines INTEGER NOT NULL DEFAULT 0 CHECK (check_lines >= 0),
  guessed_lines INTEGER NOT NULL DEFAULT 0 CHECK (guessed_lines >= 0),
  missing_minutes INTEGER CHECK (missing_minutes IS NULL OR missing_minutes > 0),
  dismissed_at TEXT,
  UNIQUE (user_id, date),
  CHECK ((status = 'done') = (outcome IS NOT NULL AND finished_at IS NOT NULL))
) STRICT;

CREATE INDEX worklog_auto_log_run_open ON worklog_auto_log_run(user_id, date) WHERE status <> 'done';

-- Dòng Jira từ chối trong một lần tự log: câu lỗi đã làm sạch, kèm nội dung lúc gửi để dòng sửa rồi thì thôi hiện.
CREATE TABLE worklog_auto_log_failure (
  run_id INTEGER NOT NULL REFERENCES worklog_auto_log_run(id) ON DELETE CASCADE,
  entry_id INTEGER NOT NULL,
  log_ticket TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  description TEXT NOT NULL,
  error TEXT NOT NULL,
  PRIMARY KEY (run_id, entry_id)
) STRICT, WITHOUT ROWID;
