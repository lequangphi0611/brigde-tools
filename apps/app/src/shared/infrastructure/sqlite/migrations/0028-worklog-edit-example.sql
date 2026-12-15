-- 099 (ADR-0046 "Bổ sung 099"): ví dụ sửa của Worklog Assistant (context Worklog). Không sửa migration cũ.
-- Mỗi hàng: một dòng AI soạn mà chính người dùng đã sửa rồi log (câu chat gốc → bản AI soạn đầu tiên → bản đã log), dùng làm few-shot riêng
-- tư cho các lượt chat sau. Bản chép riêng (không dùng thẳng `worklog_logged_entry`, giữ vô hạn): tối đa 50 hàng mỗi người (repository cắt
-- khi thêm), người dùng xoá được. `ai_entry`, `logged_entry` là JSON. `logged_entry_id` chỉ tham chiếu `worklog_logged_entry.id` (không khoá
-- ngoại; `NULL` với ví dụ gieo của harness). Không khoá ngoại sang user_account (như 0020–0027). Thời gian ISO UTC từ Clock.
CREATE TABLE worklog_edit_example (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_user_id INTEGER NOT NULL CHECK (owner_user_id > 0),
  rule_set_id INTEGER NOT NULL CHECK (rule_set_id > 0),
  rule_version INTEGER NOT NULL CHECK (rule_version > 0),
  user_text TEXT NOT NULL,
  ai_entry TEXT NOT NULL,
  logged_entry TEXT NOT NULL,
  logged_entry_id INTEGER,
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX worklog_edit_example_by_owner ON worklog_edit_example(owner_user_id, created_at, id);
