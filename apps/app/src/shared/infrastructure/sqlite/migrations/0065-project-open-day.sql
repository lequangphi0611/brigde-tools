-- 228 (ADR-0086): board (project) nào có người mở trong ngày nào (Tracking). Không lưu ai, không lưu giờ, không lưu issue.
-- `day` là ngày VN `YYYY-MM-DD`. Giữ 365 ngày, tự xoá khi có dấu mới đầu tiên của một board trong ngày.
CREATE TABLE project_open_day (
  project_id TEXT NOT NULL REFERENCES tracked_project (id),
  day TEXT NOT NULL,
  PRIMARY KEY (project_id, day)
) STRICT, WITHOUT ROWID;
