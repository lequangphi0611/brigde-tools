-- 089 (ADR-0044 "Bổ sung 089", ADR-0043): Kết nối Jira theo người của Worklog Assistant (context Worklog).
-- Liên kết định danh Jira: một tài khoản app ↔ một `key` Jira (duy nhất cả hai chiều). `key`/`name` không bao giờ ra trình duyệt.
-- PAT chỉ lưu dạng niêm phong `v1:<keyId>:<iv>:<ct>:<tag>` (kernel SecretCipher, AAD `bt-jira:v1:pat:user:<id>`), gắn địa chỉ Jira lúc lưu.
-- "Có PAT thì có liên kết" giữ ở application (một transaction), không bằng FK. Không khoá ngoại sang user_account (context không đọc bảng
-- của nhau, như 0019). Thời gian ISO UTC từ Clock.
CREATE TABLE worklog_jira_link (
  user_id INTEGER PRIMARY KEY CHECK (user_id > 0),
  jira_key TEXT NOT NULL UNIQUE,
  jira_name TEXT NOT NULL,
  display_name TEXT,
  linked_at TEXT NOT NULL,
  refreshed_at TEXT NOT NULL
) STRICT;

CREATE TABLE worklog_jira_pat (
  user_id INTEGER PRIMARY KEY CHECK (user_id > 0),
  sealed_token TEXT NOT NULL,
  token_hint TEXT NOT NULL,                                  -- dạng che (rõ), vd …WXYZ
  jira_base_url TEXT NOT NULL,                               -- địa chỉ Jira đã chuẩn hoá lúc lưu: PAT chỉ gửi tới đúng địa chỉ này
  rejected_reason TEXT CHECK (rejected_reason IN ('jira_rejected', 'identity_changed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
