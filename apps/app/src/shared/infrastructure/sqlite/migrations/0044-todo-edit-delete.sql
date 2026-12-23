-- 146 (tool Todo, context Task Board): thứ tự theo `position` và xoá mềm. Chỉ ADD COLUMN, không dựng lại bảng (ADR-0008).
-- `position` tăng dần trong một sticky (việc) hoặc một người (sticky), xếp theo (position, id); hàng cũ lấy `id` nên thứ tự không đổi.
-- `DEFAULT 0` chỉ để ADD COLUMN NOT NULL được: mọi lần ghi mới phải đặt `position`.
-- `deleted_at` ISO UTC từ Clock, NULL = còn. Xoá sticky không đánh dấu từng việc của nó.
ALTER TABLE todo_sticky ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
ALTER TABLE todo_sticky ADD COLUMN deleted_at TEXT;
ALTER TABLE todo_task ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
ALTER TABLE todo_task ADD COLUMN deleted_at TEXT;
UPDATE todo_sticky SET position = id;
UPDATE todo_task SET position = id;
