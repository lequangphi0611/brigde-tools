-- 018 (ADR-0088): tạm dừng quét một board (Tracking) và giữ job dịch của board đó (Translation).
-- scan_state: on = đang quét; paused = admin tạm dừng; catching_up = đã bấm quét lại, chờ vòng quét bù đầu tiên xong.
-- scan_paused_at: dữ liệu của board cũ từ lúc này; có giá trị cho tới khi quét bù xong. scan_resumed_at giữ lại để đếm "không ai mở" (228) từ đầu.
ALTER TABLE tracked_project ADD COLUMN scan_state TEXT NOT NULL DEFAULT 'on' CHECK (scan_state IN ('on', 'paused', 'catching_up'));
ALTER TABLE tracked_project ADD COLUMN scan_paused_at TEXT CHECK ((scan_paused_at IS NULL) = (scan_state = 'on'));
ALTER TABLE tracked_project ADD COLUMN scan_paused_by_user_id INTEGER CHECK (scan_paused_by_user_id IS NULL OR scan_paused_by_user_id > 0);
ALTER TABLE tracked_project ADD COLUMN scan_resumed_at TEXT;

-- Job của issue không còn board nào đang quét: worker không lấy, không tính là đang chờ, tới khi issue được quét lại.
ALTER TABLE job ADD COLUMN held INTEGER NOT NULL DEFAULT 0 CHECK (held IN (0, 1));

-- job_content.reason nhận thêm 'catch_up' (dịch bù: không toast, không làm issue thành chưa đọc). Dựng lại bảng như 0007.
CREATE TABLE job_content_new (
  job_id INTEGER NOT NULL REFERENCES job (id) ON DELETE CASCADE,
  content_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('new_issue', 'new_comment', 'edited', 'requested', 'catch_up')),
  PRIMARY KEY (job_id, content_id)
) STRICT;
INSERT INTO job_content_new (job_id, content_id, reason) SELECT job_id, content_id, reason FROM job_content ORDER BY rowid;
DROP TABLE job_content;
ALTER TABLE job_content_new RENAME TO job_content;
