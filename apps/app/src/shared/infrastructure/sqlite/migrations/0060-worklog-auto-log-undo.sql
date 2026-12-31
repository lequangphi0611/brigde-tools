-- 207 (ADR-0077 mục 7, tool Worklog Assistant, context Worklog): hoàn tác lần tự log. Không sửa migration cũ. Thời gian ISO UTC từ Clock.
-- `undo`: NULL = tool chưa đụng tới worklog này từ lúc log; 'deleting' = đã gửi (hoặc sắp gửi) lệnh xoá mà chưa biết kết quả; 'undone' = chắc
-- chắn đã rời Jira. `undo_entry_id`: dòng nháp đã trả lại, không khoá ngoại vì người dùng xoá dòng được.
ALTER TABLE worklog_logged_entry ADD COLUMN undo TEXT CHECK (undo IS NULL OR undo IN ('deleting', 'undone'));
ALTER TABLE worklog_logged_entry ADD COLUMN undo_entry_id INTEGER;
ALTER TABLE worklog_logged_entry ADD COLUMN undone_at TEXT;

-- Kết quả tự log đếm theo lô mỗi lần banner hỏi lại.
CREATE INDEX worklog_logged_entry_by_batch ON worklog_logged_entry(batch_id);
