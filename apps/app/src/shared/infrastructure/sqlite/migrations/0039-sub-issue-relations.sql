-- 054a (ADR-0058): quan hệ cha/con Sub-issues gốc của GitHub, đọc ở lần quét board, ghi khi khác (Tracking).
-- project_issue.status: tên option Status của item trên board này (NULL = không đọc field / field không có / chưa có giá trị).
-- issue_relation: một hàng mỗi issue đã quan sát quan hệ (vắng hàng = chưa quan sát); cha lưu bản thẻ lúc quét (có thể ngoài board).
-- issue_sub_issue: danh sách con theo thứ tự GitHub; child_node_id NULL = node con không đọc được. Không backfill.
ALTER TABLE project_issue ADD COLUMN status TEXT;

CREATE TABLE issue_relation (
  issue_id TEXT PRIMARY KEY REFERENCES issue (id),
  parent_node_id TEXT,
  parent_repo TEXT,
  parent_number INTEGER,
  parent_url TEXT,
  parent_title TEXT,
  parent_state TEXT CHECK (parent_state IN ('OPEN', 'CLOSED')),
  sub_issue_total INTEGER NOT NULL CHECK (sub_issue_total >= 0),
  CHECK (
    (parent_node_id IS NULL AND parent_repo IS NULL AND parent_number IS NULL AND parent_url IS NULL AND parent_title IS NULL AND parent_state IS NULL)
    OR (parent_node_id IS NOT NULL AND parent_repo IS NOT NULL AND parent_number IS NOT NULL AND parent_url IS NOT NULL AND parent_title IS NOT NULL AND parent_state IS NOT NULL)
  )
) STRICT;

CREATE TABLE issue_sub_issue (
  parent_id TEXT NOT NULL REFERENCES issue (id),
  position INTEGER NOT NULL CHECK (position >= 0),
  child_node_id TEXT,
  repo TEXT,
  number INTEGER,
  url TEXT,
  title TEXT,
  state TEXT CHECK (state IN ('OPEN', 'CLOSED')),
  PRIMARY KEY (parent_id, position),
  CHECK (
    (child_node_id IS NULL AND repo IS NULL AND number IS NULL AND url IS NULL AND title IS NULL AND state IS NULL)
    OR (child_node_id IS NOT NULL AND repo IS NOT NULL AND number IS NOT NULL AND url IS NOT NULL AND title IS NOT NULL AND state IS NOT NULL)
  )
) STRICT;
