-- 013a (ADR-0021): nhiều project. tracked_project giữ CloseRule, số hiệu, nguồn, trạng thái theo dõi, bản ghi poll;
-- project_issue là quan hệ issue ↔ project nhiều-nhiều. issue.project_id = project gốc (bất biến), issue.closed = đóng hiệu lực.
ALTER TABLE tracked_project ADD COLUMN status_field TEXT NOT NULL DEFAULT 'Status';
ALTER TABLE tracked_project ADD COLUMN closed_statuses TEXT NOT NULL DEFAULT '[]';   -- JSON mảng tên option
ALTER TABLE tracked_project ADD COLUMN source TEXT NOT NULL DEFAULT 'config' CHECK (source IN ('config', 'app'));
ALTER TABLE tracked_project ADD COLUMN seq INTEGER;                                  -- số hiệu project, không dùng lại
ALTER TABLE tracked_project ADD COLUMN removed_at TEXT;                              -- NULL = đang theo dõi
ALTER TABLE tracked_project ADD COLUMN last_poll_finished_at TEXT;
ALTER TABLE tracked_project ADD COLUMN last_poll_status TEXT;
ALTER TABLE tracked_project ADD COLUMN last_poll_reason TEXT;

UPDATE tracked_project SET seq = (SELECT COUNT(*) FROM tracked_project t2 WHERE t2.rowid <= tracked_project.rowid);
CREATE UNIQUE INDEX tracked_project_seq ON tracked_project (seq);

CREATE TABLE project_issue (
  project_id TEXT NOT NULL REFERENCES tracked_project (id),
  issue_id TEXT NOT NULL REFERENCES issue (id),
  closed INTEGER NOT NULL CHECK (closed IN (0, 1)),            -- đóng theo CloseRule của project này
  on_board INTEGER NOT NULL DEFAULT 1 CHECK (on_board IN (0, 1)),
  PRIMARY KEY (project_id, issue_id)
) STRICT;
CREATE INDEX project_issue_issue_id ON project_issue (issue_id);

INSERT INTO project_issue (project_id, issue_id, closed, on_board)
  SELECT project_id, id, closed, 1 FROM issue;
