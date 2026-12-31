-- 223 (ADR-0087): tin admin gửi cho member (context Tin nhắn và góp ý). Người nhận chốt lúc gửi, mỗi người một hàng.
-- Không lưu giờ đọc. Không khoá ngoại sang user_account (khác context, như 0021, 0040, 0053). `sent_at` là ISO UTC từ Clock.
CREATE TABLE member_message (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sent_by INTEGER NOT NULL CHECK (sent_by > 0),
  sent_at TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('info', 'important')),
  target TEXT NOT NULL CHECK (target IN ('people', 'tool', 'everyone')),   -- nhóm nhận đã chọn, chỉ để hiện lại
  tool TEXT,                                                                -- id tool khi `target` = 'tool'
  body TEXT NOT NULL CHECK (body <> ''),
  CHECK ((target = 'tool') = (tool IS NOT NULL))
) STRICT;

CREATE TABLE member_message_recipient (
  user_id INTEGER NOT NULL CHECK (user_id > 0),
  message_id INTEGER NOT NULL REFERENCES member_message (id),
  read INTEGER NOT NULL DEFAULT 0 CHECK (read IN (0, 1)),
  PRIMARY KEY (user_id, message_id)
) STRICT, WITHOUT ROWID;
-- Đếm và liệt kê người nhận của một tin.
CREATE INDEX member_message_recipient_by_message ON member_message_recipient (message_id, user_id, read);
