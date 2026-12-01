-- Bằng chứng "đã báo" của toast (007, ADR-0016): mỗi (issue, kind) tối đa một hàng, gửi tối đa một lần.
CREATE TABLE toast (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL,
  issue_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('new_issue')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'sending', 'sent', 'failed')),
  last_error TEXT,                     -- mã lỗi (ToastErrorCode), không chứa nội dung
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (issue_id, kind)
) STRICT;
CREATE INDEX toast_pending ON toast (status, created_at, id);
