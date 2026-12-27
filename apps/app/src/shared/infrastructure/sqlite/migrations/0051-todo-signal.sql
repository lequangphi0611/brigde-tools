-- 150a (tool Todo, context Task Board): tín hiệu ưu tiên (cờ Quan trọng, hạn) người dùng tự đặt, mỗi người mỗi tham chiếu một hàng.
-- `important_at`: ISO UTC từ Clock, NULL = không quan trọng. `due`: ngày YYYY-MM-DD, NULL = không hạn.
-- `ref_id` TEXT vì id issue là chuỗi (150b); id việc ghi và tìm bằng chuỗi String(id). Không khoá ngoại, không CHECK trên `kind`
-- (luật ở domain, như 0045). Hàng chỉ có khi người dùng đặt; bỏ cả hai thì hàng ở lại với hai NULL.
CREATE TABLE todo_signal (
  user_id INTEGER NOT NULL CHECK (user_id > 0),
  kind TEXT NOT NULL,
  ref_id TEXT NOT NULL,
  important_at TEXT,
  due TEXT,
  PRIMARY KEY (user_id, kind, ref_id)
) STRICT, WITHOUT ROWID;
