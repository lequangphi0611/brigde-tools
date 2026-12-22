-- 120a (ADR-0056 QĐ 6): mốc đã xem màn project của từng người xem (Tracking). Không sửa migration cũ.
-- Mục "mới" ở /admin/projects = mục hoạt động (board được thêm) của người khác sau mốc này. Mốc chỉ tiến (adapter lưu max(cũ, mới)).
-- Theo người xem 'user:<id>' (ADR-0029, như issue_read_mark); không FK (khác context). Không gieo dữ liệu.
CREATE TABLE project_activity_seen (
  viewer_id TEXT PRIMARY KEY NOT NULL,            -- người xem 'user:<id>'
  seen_up_to TEXT NOT NULL                        -- ISO UTC
) STRICT;
