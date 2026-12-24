-- 159 (tool Todo, context Task Board, ADR-0064): bảng tự do. Chỉ ADD COLUMN và thêm bảng (ADR-0008).
-- `x`, `y` NULL = sticky chưa có toạ độ (mọi hàng cũ). `todo_board` không có hàng = lưới; không khoá ngoại sang bảng tài khoản.
ALTER TABLE todo_sticky ADD COLUMN x INTEGER;
ALTER TABLE todo_sticky ADD COLUMN y INTEGER;
CREATE TABLE todo_board (user_id INTEGER PRIMARY KEY, layout TEXT NOT NULL) STRICT;
