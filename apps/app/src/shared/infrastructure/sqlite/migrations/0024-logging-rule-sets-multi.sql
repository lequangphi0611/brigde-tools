-- 094 (ADR-0045 "Bổ sung 094"): nhiều bộ rule mỗi người, tên bộ, bộ đang dùng, xoá mềm. Không sửa 0023, không đụng
-- logging_rule_set_version (phiên bản bất biến; `content` 093 `{"rows":[...]}` đã ở dạng chuẩn của 094, khoá `instruction` chỉ có khi khác
-- rỗng). Mỗi người có tối đa một bộ ở 093 ⇒ đặt mọi bộ cũ là bộ đang dùng giữ được invariant "≥ 1 bộ còn sống ⇔ đúng một bộ đang dùng".
-- Tên duy nhất (không phân biệt hoa thường, Unicode) kiểm ở application trong transaction, không index (SQLite lower() chỉ ASCII).
DROP INDEX logging_rule_set_one_per_owner;

ALTER TABLE logging_rule_set ADD COLUMN name TEXT NOT NULL DEFAULT 'Bộ rule 1';
ALTER TABLE logging_rule_set ADD COLUMN active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1));
-- NULL = còn sống. Bộ đã xoá không bao giờ là bộ đang dùng.
ALTER TABLE logging_rule_set ADD COLUMN deleted_at TEXT CHECK (deleted_at IS NULL OR active = 0);

UPDATE logging_rule_set SET active = 1;

CREATE UNIQUE INDEX logging_rule_set_one_active ON logging_rule_set(owner_user_id) WHERE active = 1;
