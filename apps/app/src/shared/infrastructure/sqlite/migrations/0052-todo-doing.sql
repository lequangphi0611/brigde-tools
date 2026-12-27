-- 195 (tool Todo, context Task Board): nhãn "Đang làm" người dùng tự đặt. `doing_at`: ISO UTC từ Clock, NULL = không đang làm.
-- Cùng hàng tín hiệu với cờ và hạn (0051), mỗi lệnh chỉ ghi một cột.
ALTER TABLE todo_signal ADD COLUMN doing_at TEXT;
