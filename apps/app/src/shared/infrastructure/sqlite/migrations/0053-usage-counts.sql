-- 220 (ADR-0086): số đo vận hành, phần lượt dùng (context Số đo vận hành). Không lưu giờ theo người, màn hình hay nội dung.
-- `day` là ngày VN `YYYY-MM-DD`. `tool` là id tool (ADR-0028). Không khoá ngoại sang user_account (khác context, như 0021, 0040).
-- Giữ 365 ngày, tự xoá ở lượt dùng đầu tiên của ngày; `day` đứng đầu khoá để xoá và đọc theo khoảng ngày.
CREATE TABLE usage_day (
  day TEXT NOT NULL,
  user_id INTEGER NOT NULL CHECK (user_id > 0),
  tool TEXT NOT NULL,
  opens INTEGER NOT NULL CHECK (opens >= 0),        -- lượt mở (web báo)
  actions INTEGER NOT NULL CHECK (actions >= 0),    -- lượt thao tác (route ghi 2xx, server đếm)
  PRIMARY KEY (day, user_id, tool)
) STRICT, WITHOUT ROWID;

-- Số người dùng cùng lúc cao nhất của ngày; `at` (ISO UTC từ Clock) là lúc đạt số đó. Không kèm tên ai.
CREATE TABLE usage_peak (
  day TEXT PRIMARY KEY NOT NULL,
  users INTEGER NOT NULL CHECK (users > 0),
  at TEXT NOT NULL
) STRICT, WITHOUT ROWID;
