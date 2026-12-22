-- 116 (ADR-0054): người yêu cầu + luật key của job dịch, nguồn key của lần chạy gần nhất (Translation phía app). Không sửa migration cũ.
-- Hàng cũ: cả ba NULL (job của app/poll, chưa chạy lần nào). Không FK sang bảng tài khoản (khác context, như user_project_grant).
-- requester_user_id và requester_key_rule cùng NULL hoặc cùng có giá trị.
ALTER TABLE job ADD COLUMN requester_user_id INTEGER CHECK (requester_user_id IS NULL OR requester_user_id > 0);
ALTER TABLE job ADD COLUMN requester_key_rule TEXT CHECK (
  CASE WHEN requester_key_rule IS NULL THEN requester_user_id IS NULL
       ELSE requester_key_rule IN ('app', 'requester') AND requester_user_id IS NOT NULL END
);                                                -- 'app' = radio + key app; 'requester' = luật key chung của người yêu cầu
ALTER TABLE job ADD COLUMN last_key_source TEXT CHECK (last_key_source IS NULL OR last_key_source IN ('app', 'user', 'cli'));
