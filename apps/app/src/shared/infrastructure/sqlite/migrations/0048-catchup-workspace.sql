-- 173 (tool Slack Catchup, context Catchup): workspace Slack mà admin cho phép tool đọc. Không token, không nội dung Slack.
-- `id` AUTOINCREMENT: 174 gắn token và 176 gắn memo theo id; id đã xoá không được cấp lại cho workspace khác (tiền lệ 0015, 0043).
-- `host` là host đầy đủ mà token phải khớp đúng (`<tên>.slack.com`). Luật của tên và host ở domain. `added_by` không khoá ngoại (như 0021).
CREATE TABLE catchup_workspace (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  host TEXT NOT NULL UNIQUE,
  added_at TEXT NOT NULL,
  added_by INTEGER NOT NULL CHECK (added_by > 0)
) STRICT;
