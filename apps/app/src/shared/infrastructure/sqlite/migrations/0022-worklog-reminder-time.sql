-- 092 (ADR-0044 "Bổ sung 092"): giờ nhắc log work theo người của Worklog Assistant (context Worklog). Mỗi người tự đặt tối đa 5 giờ
-- `HH:mm` giờ VN (00:00–23:59; kiểm ở domain). Không giờ mặc định (không hàng nào = không banner). Độc lập với kết nối Jira (gỡ liên kết /
-- xoá token không xoá giờ nhắc). Không khoá ngoại sang user_account (như 0020, 0021). Thời gian ISO UTC từ Clock.
CREATE TABLE worklog_reminder_time (
  user_id INTEGER NOT NULL CHECK (user_id > 0),
  time TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, time)
) STRICT, WITHOUT ROWID;
