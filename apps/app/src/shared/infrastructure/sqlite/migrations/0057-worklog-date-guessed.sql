-- 202 (tool Worklog Assistant, context Worklog): ngày của dòng nháp là ngày tool đoán (người dùng không nói ngày) và chưa ai xác nhận.
-- Dòng có từ trước: 0 (không biết nguồn ngày, coi là rõ).
ALTER TABLE worklog_draft_entry ADD COLUMN date_guessed INTEGER NOT NULL DEFAULT 0 CHECK (date_guessed IN (0, 1));
