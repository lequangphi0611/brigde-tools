-- 176 (tool Slack Catchup, context Catchup): memo của từng người, chỉ chủ xem. Không lưu tin gốc: `content` và `notes` là JSON gồm ý do AI
-- viết, mã, số đếm và `ts` của tin được dẫn; không chữ hay người viết của tin Slack.
-- `status = 'running'` tối đa một hàng trong cả app: một memo mỗi lúc (ADR-0073).
-- Không khoá ngoại (như 0048, 0049): xoá memo (177) phải xoá cả ba bảng trong một transaction; id không cấp lại.
CREATE TABLE catchup_memo (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL CHECK (user_id > 0),
  status TEXT NOT NULL CHECK (status IN ('running', 'done', 'partial', 'failed', 'cancelled', 'interrupted')),
  reason TEXT,
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  call_names TEXT NOT NULL,
  content TEXT,
  created_at TEXT NOT NULL,
  finished_at TEXT
) STRICT;
CREATE INDEX catchup_memo_by_user ON catchup_memo (user_id, id);
CREATE UNIQUE INDEX catchup_memo_one_running ON catchup_memo (status) WHERE status = 'running';

-- Channel đã chọn, chụp tên và host lúc tạo để memo còn đọc được khi workspace bị gỡ (178). `read_status`, `notes` NULL tới khi có kết quả.
CREATE TABLE catchup_memo_channel (
  memo_id INTEGER NOT NULL,
  position INTEGER NOT NULL CHECK (position > 0),
  workspace_id INTEGER NOT NULL,
  workspace_name TEXT NOT NULL,
  workspace_host TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  channel_name TEXT NOT NULL,
  is_private INTEGER NOT NULL CHECK (is_private IN (0, 1)),
  read_status TEXT,
  notes TEXT,
  PRIMARY KEY (memo_id, position)
) STRICT;

-- Số đo mỗi request tới gateway AI: chỉ mã và số. Token NULL khi gateway không báo.
CREATE TABLE catchup_memo_ai_call (
  memo_id INTEGER NOT NULL,
  seq INTEGER NOT NULL CHECK (seq > 0),
  step TEXT NOT NULL,
  channel TEXT,
  attempt INTEGER NOT NULL,
  content_chars INTEGER NOT NULL,
  result TEXT NOT NULL,
  input_tokens INTEGER,
  output_tokens INTEGER,
  ms INTEGER NOT NULL,
  PRIMARY KEY (memo_id, seq)
) STRICT;
