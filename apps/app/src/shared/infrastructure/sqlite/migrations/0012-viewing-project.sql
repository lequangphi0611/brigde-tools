-- 048 (ADR-0029): project đang xem theo người xem. Trước 029 viewer_id luôn 'local'.
CREATE TABLE viewing_project (
  viewer_id TEXT PRIMARY KEY NOT NULL,                              -- người xem (chuỗi mờ)
  project_id TEXT NOT NULL REFERENCES tracked_project (id),
  selected_at TEXT NOT NULL                                         -- ISO UTC từ Clock
) STRICT;
