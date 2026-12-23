-- 135: lọc Backlog theo label và bộ lọc đã lưu theo người (Tracking). Không sửa migration cũ.

-- Tập label của Issue quan sát ở lần quét board (ADR-0022 "Bổ sung (135)"), một hàng mỗi issue; ghi khi khác. Vắng hàng = chưa quan sát.
CREATE TABLE issue_label_set (
  issue_id TEXT NOT NULL PRIMARY KEY REFERENCES issue (id),
  labels TEXT NOT NULL,                                             -- JSON mảng tên label như GitHub trả (tối đa 20, thứ tự GitHub)
  total INTEGER NOT NULL,                                           -- labels.totalCount; > số tên = tập bị cắt
  observed_at TEXT NOT NULL                                         -- ISO UTC từ Clock
) STRICT;

-- Bộ lọc Backlog đã lưu của từng người xem cho từng board ('user:<id>', ADR-0029, như claimable_status). Bộ lọc mặc định = không có hàng.
-- Gỡ board (thôi theo dõi mềm) không xoá hàng.
CREATE TABLE backlog_filter (
  viewer_id TEXT NOT NULL,                                          -- người xem (chuỗi mờ)
  project_id TEXT NOT NULL REFERENCES tracked_project (id),
  filter TEXT NOT NULL,                                             -- JSON { state, statuses, labels, unassigned, claimable }, đã chuẩn hoá
  updated_at TEXT NOT NULL,                                         -- ISO UTC từ Clock
  PRIMARY KEY (viewer_id, project_id)
) STRICT;
