-- 091 (ADR-0044 "Bổ sung 091"): ngày nghỉ theo người của Worklog Assistant (context Worklog). Người dùng tự đánh dấu cho chính mình
-- (kể cả ngày lễ); không danh sách chung, không lý do nghỉ. `day` là ngày VN `YYYY-MM-DD` (Thứ Hai … Thứ Sáu, trong [2000-01-01,
-- hôm nay + 366], giữ ở domain). Độc lập với kết nối Jira (gỡ liên kết / xoá token không xoá ngày nghỉ). Không khoá ngoại sang
-- user_account (như 0019, 0020). Thời gian ISO UTC từ Clock.
CREATE TABLE worklog_day_off (
  user_id INTEGER NOT NULL CHECK (user_id > 0),
  day TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, day)
) STRICT, WITHOUT ROWID;
