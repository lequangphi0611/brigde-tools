-- 145 (tool Todo, context Task Board): sticky và việc gõ tay của từng người. Không khoá ngoại sang user_account (như 0021).
-- `id` AUTOINCREMENT ở CẢ HAI bảng: story sau xoá được việc và lưu tham chiếu {loại, id} (dải Hôm nay); không có AUTOINCREMENT thì
-- SQLite có thể cấp lại id cũ và tham chiếu trỏ sang thứ khác (tiền lệ 0015, 0023).
-- `sticky_id` KHÔNG `ON DELETE CASCADE` (ADR-0008: dựng lại bảng cha trong migration sau sẽ xoá dây chuyền bảng con).
-- Tên sticky không `UNIQUE` và `color` không `CHECK` ở DB: luật nằm ở domain, đổi bảng màu không cần migration.
-- `client_key`: khoá web sinh cho mỗi lần gửi, gửi lại không tạo thêm. Thời gian ISO UTC từ Clock; `done_at` NULL = chưa xong.
CREATE TABLE todo_sticky (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL CHECK (user_id > 0),
  name TEXT NOT NULL,
  color INTEGER NOT NULL,
  client_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, client_key)
) STRICT;

CREATE TABLE todo_task (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL CHECK (user_id > 0),
  sticky_id INTEGER NOT NULL REFERENCES todo_sticky (id),
  title TEXT NOT NULL,
  client_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  done_at TEXT,
  UNIQUE (user_id, client_key)
) STRICT;

CREATE INDEX todo_task_by_sticky ON todo_task (user_id, sticky_id);
