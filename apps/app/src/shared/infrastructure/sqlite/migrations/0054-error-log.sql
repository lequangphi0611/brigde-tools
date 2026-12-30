-- 221 (ADR-0086): số đo vận hành, phần lỗi của app (context Số đo vận hành). Chỉ mã lỗi, không thông điệp, không nội dung, không địa chỉ.
-- `user_id` = 0: không của ai (việc nền của app). `day` là ngày VN `YYYY-MM-DD`. Giờ là ISO UTC từ Clock. Không khoá ngoại (như 0053).
-- `kind`: `system` app tự hỏng, `external` hệ ngoài hỏng, `web` trang hỏng ở máy người dùng, `input` người dùng bị từ chối.

-- Dòng chi tiết, giữ 30 ngày. Lặp lại trong 10 phút thì cộng vào dòng cũ. Tối đa 300 dòng mỗi người mỗi ngày.
CREATE TABLE error_event (
  id INTEGER PRIMARY KEY,
  day TEXT NOT NULL,
  user_id INTEGER NOT NULL CHECK (user_id >= 0),
  tool TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('system', 'external', 'web', 'input')),
  code TEXT NOT NULL,                               -- `mã` hoặc `mã:lý_do`
  source TEXT NOT NULL,                             -- đường khai báo của route, tên việc nền, hoặc vị trí trong file JS
  first_at TEXT NOT NULL,
  last_at TEXT NOT NULL,
  count INTEGER NOT NULL CHECK (count > 0)
) STRICT;
-- Tìm dòng đang mở, đếm trần theo người, và xoá theo ngày.
CREATE INDEX error_event_day_user ON error_event (day, user_id);

-- Số lỗi theo ngày, giữ 365 ngày.
CREATE TABLE error_day (
  day TEXT NOT NULL,
  user_id INTEGER NOT NULL CHECK (user_id >= 0),
  tool TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('system', 'external', 'web', 'input')),
  code TEXT NOT NULL,
  count INTEGER NOT NULL CHECK (count > 0),
  PRIMARY KEY (day, user_id, tool, kind, code)
) STRICT, WITHOUT ROWID;
