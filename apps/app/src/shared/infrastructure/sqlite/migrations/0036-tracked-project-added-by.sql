-- 118 (ADR-0055 QĐ 3): "Thêm bởi" của project: người thêm từ UI (userId của Identity) + lúc thêm (ISO UTC từ Clock). Không sửa migration cũ.
-- Hàng cũ và hàng do cấu hình (source = 'config') tạo: cả hai NULL. Không FK sang bảng tài khoản (khác context, như job.requester_user_id).
-- added_by_user_id và added_at cùng NULL hoặc cùng có giá trị.
ALTER TABLE tracked_project ADD COLUMN added_by_user_id INTEGER CHECK (added_by_user_id IS NULL OR added_by_user_id > 0);
ALTER TABLE tracked_project ADD COLUMN added_at TEXT CHECK ((added_at IS NULL) = (added_by_user_id IS NULL));
