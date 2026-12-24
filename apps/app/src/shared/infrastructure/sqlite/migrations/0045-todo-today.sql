-- 147 (tool Todo, context Task Board): mục Hôm nay, mỗi người mỗi ngày giờ VN (`day` = YYYY-MM-DD) mỗi tham chiếu một hàng.
-- Khoá tự nhiên (user_id, day, kind, ref_id): gửi lại hay hai tab cùng đưa vào đều ra một hàng.
-- `ref_id` TEXT vì id issue là chuỗi (149); id việc ghi và tìm bằng chuỗi String(id). Không khoá ngoại, không CHECK trên `kind`
-- (luật ở domain, như 0043) nên 149 không phải dựng lại bảng.
-- Không hàng nào bị xoá: bỏ khỏi Hôm nay đặt `removed_at` (ISO UTC từ Clock), đưa lại thì về NULL.
CREATE TABLE todo_today_item (
  user_id INTEGER NOT NULL CHECK (user_id > 0),
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  ref_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  chosen_at TEXT NOT NULL,
  removed_at TEXT,
  PRIMARY KEY (user_id, day, kind, ref_id)
) STRICT, WITHOUT ROWID;
