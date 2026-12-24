-- 157 (tool Todo, context Task Board, ADR-0063): sticky con mở từ một việc. Chỉ ADD COLUMN và index, không dựng lại bảng (ADR-0008).
-- `parent_task_id` NULL = sticky chủ đề (mọi hàng cũ). Không khoá ngoại: còn hay mất suy từ nhánh, hàng không bao giờ bị xoá thật.
-- Sticky con ghi `name = ''`, `color = 0` (hai cột NOT NULL từ 0043); tên và màu của nó suy từ việc gốc.
ALTER TABLE todo_sticky ADD COLUMN parent_task_id INTEGER;
CREATE UNIQUE INDEX todo_sticky_one_child ON todo_sticky (user_id, parent_task_id) WHERE parent_task_id IS NOT NULL AND deleted_at IS NULL;
