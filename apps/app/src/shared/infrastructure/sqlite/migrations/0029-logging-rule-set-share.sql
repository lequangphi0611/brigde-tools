-- 100 (ADR-0045 "Bổ sung 100"): bản share bộ rule của Worklog Assistant (context Logging Rules). Không sửa migration cũ.
-- Mỗi bộ tối đa một bản share (khoá chính `rule_set_id`): con trỏ ghim tới đúng một phiên bản đã lưu (khoá ngoại ghép tới
-- `logging_rule_set_version`) + tên bộ lúc share. Không cột chủ (đọc qua `logging_rule_set`), không cột nội dung (đọc phiên bản bất biến),
-- không bảng ghi ai đã copy (copy không theo dõi gốc). Xoá mềm bộ xoá bản share trong cùng transaction (application). Thời gian ISO UTC từ Clock.
CREATE TABLE logging_rule_set_share (
  rule_set_id INTEGER PRIMARY KEY REFERENCES logging_rule_set(id),
  version INTEGER NOT NULL CHECK (version > 0),
  name TEXT NOT NULL,
  shared_at TEXT NOT NULL,
  FOREIGN KEY (rule_set_id, version) REFERENCES logging_rule_set_version(rule_set_id, version)
) STRICT;

CREATE INDEX logging_rule_set_share_by_time ON logging_rule_set_share(shared_at, rule_set_id);
