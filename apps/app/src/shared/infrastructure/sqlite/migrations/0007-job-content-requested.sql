-- Dịch ngay (011): job_content.reason nhận thêm 'requested'. SQLite không sửa được CHECK nên dựng lại bảng.
-- job_content là bảng con (không bảng nào tham chiếu tới nó) nên DROP không vướng khoá ngoại.
CREATE TABLE job_content_new (
  job_id INTEGER NOT NULL REFERENCES job (id) ON DELETE CASCADE,
  content_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('new_issue', 'new_comment', 'edited', 'requested')),
  PRIMARY KEY (job_id, content_id)
) STRICT;
INSERT INTO job_content_new (job_id, content_id, reason) SELECT job_id, content_id, reason FROM job_content ORDER BY rowid;
DROP TABLE job_content;
ALTER TABLE job_content_new RENAME TO job_content;
