-- 093 (ADR-0045): bộ rule log work của Worklog Assistant (context Logging Rules). Mỗi bộ có các phiên bản bất biến (không sửa, không
-- xoá); phiên bản hiện hành = lớn nhất. 093: mỗi người tối đa một bộ (index duy nhất theo owner; 094 xoá index này bằng migration mới khi
-- cho nhiều bộ). AUTOINCREMENT để ID bộ không bao giờ dùng lại. `content` là JSON `{ "rows": [...] }` đã chuẩn hoá (094 thêm khoá
-- `instruction` theo kiểu chỉ thêm). Không khoá ngoại sang user_account (như 0020–0022). Thời gian ISO UTC từ Clock.
CREATE TABLE logging_rule_set (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_user_id INTEGER NOT NULL CHECK (owner_user_id > 0),
  created_at TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX logging_rule_set_one_per_owner ON logging_rule_set(owner_user_id);

CREATE TABLE logging_rule_set_version (
  rule_set_id INTEGER NOT NULL REFERENCES logging_rule_set(id),
  version INTEGER NOT NULL CHECK (version > 0),
  content TEXT NOT NULL,
  saved_at TEXT NOT NULL,
  PRIMARY KEY (rule_set_id, version)
) STRICT, WITHOUT ROWID;
