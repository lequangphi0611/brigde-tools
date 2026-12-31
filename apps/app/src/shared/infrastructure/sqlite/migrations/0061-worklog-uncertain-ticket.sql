-- 206 (tool Worklog Assistant, context Worklog): ticket đã gửi lên Jira của dòng nháp chưa rõ, để link "kiểm trên Jira" không đi theo ticket đang sửa.
-- Không sửa migration cũ. Dấu có từ trước không biết ticket đã gửi: để NULL, không đoán.
ALTER TABLE worklog_draft_entry ADD COLUMN uncertain_ticket TEXT;
