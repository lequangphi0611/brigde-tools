-- 134: tập Status "có thể nhận" của từng người xem cho từng board (Tracking), dùng cho nút "Việc có thể nhận" ở Backlog. Không sửa migration cũ.
-- Theo người xem 'user:<id>' (ADR-0029, như viewing_project). Danh sách rỗng = không có hàng. Gỡ board (thôi theo dõi mềm) không xoá hàng.
CREATE TABLE claimable_status (
  viewer_id TEXT NOT NULL,                                          -- người xem (chuỗi mờ)
  project_id TEXT NOT NULL REFERENCES tracked_project (id),
  statuses TEXT NOT NULL,                                           -- JSON mảng tên option Status, đã chuẩn hoá, giữ thứ tự chọn
  updated_at TEXT NOT NULL,                                         -- ISO UTC từ Clock
  PRIMARY KEY (viewer_id, project_id)
) STRICT;
