-- 205 (ADR-0077, tool Worklog Assistant, context Worklog): hẹn giờ tự log nháp. Không sửa migration cũ. Không khoá ngoại sang user_account (như
-- 0020–0026). Thời gian ISO UTC từ Clock. Lần chạy và kết quả là của 206, thêm ở migration riêng.
-- `held`: người dùng không cho tự log dòng này; log tay không xét. Dòng có từ trước: 0.
ALTER TABLE worklog_draft_entry ADD COLUMN held INTEGER NOT NULL DEFAULT 0 CHECK (held IN (0, 1));

-- Một hàng mỗi người đã lưu lịch hoặc đã bỏ gợi ý. `first_enabled_at`: lần bật đầu tiên (NULL = chưa từng bật).
CREATE TABLE worklog_auto_log_schedule (
  user_id INTEGER PRIMARY KEY CHECK (user_id > 0),
  enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  threshold_minutes INTEGER NOT NULL CHECK (threshold_minutes BETWEEN 30 AND 720),
  first_enabled_at TEXT,
  hint_dismissed_at TEXT,
  updated_at TEXT NOT NULL
) STRICT;

-- Giờ hẹn của nháp từng thứ (1 = Thứ Hai … 7 = Chủ Nhật), `time` là `HH:mm` giờ VN. Không hàng nào = chưa lưu lịch. Tắt lịch thì giữ nguyên.
CREATE TABLE worklog_auto_log_day (
  user_id INTEGER NOT NULL CHECK (user_id > 0),
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  time TEXT NOT NULL,
  run_on TEXT NOT NULL CHECK (run_on IN ('same_day', 'next_workday')),
  PRIMARY KEY (user_id, weekday)
) STRICT, WITHOUT ROWID;
