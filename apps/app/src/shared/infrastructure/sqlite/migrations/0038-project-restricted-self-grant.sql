-- 119 (ADR-0057 QĐ 1, QĐ 5): "board hạn chế" + lịch sử tự cấp quyền xem (Tracking). Không sửa migration cũ.
-- Câu 1 = Mở sẵn: KHÔNG UPDATE; mọi hàng có sẵn (config, admin thêm, member thêm qua 118, đã bỏ) nhận 0 = không hạn chế.
-- Giá trị khi tạo/theo dõi lại do ứng dụng đặt theo đường ghi (defaultRestricted); admin đổi trên /admin/projects.
ALTER TABLE tracked_project ADD COLUMN restricted INTEGER NOT NULL DEFAULT 0 CHECK (restricted IN (0, 1));

-- Mỗi lượt tự cấp một hàng (tự cấp lại sau khi bị thu hồi là hàng mới). Gỡ board (120a) xoá lịch sử của board.
-- user_id = id tài khoản của Identity; không FK sang bảng tài khoản (khác context, như added_by_user_id).
CREATE TABLE project_self_grant (
  id INTEGER PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES tracked_project(id),
  user_id INTEGER NOT NULL CHECK (user_id > 0),
  granted_at TEXT NOT NULL                        -- ISO UTC từ Clock
) STRICT;
CREATE INDEX project_self_grant_by_project ON project_self_grant (project_id, granted_at);
