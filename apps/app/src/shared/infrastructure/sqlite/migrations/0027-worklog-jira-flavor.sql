-- 102 (ADR-0047): Loại Jira của thông tin đăng nhập và liên kết định danh Jira (context Worklog). Không sửa migration cũ.
-- `worklog_jira_pat` giữ "thông tin đăng nhập Jira" của cả hai loại: `server` = PAT (niêm phong `jira/pat`, như 0020); `cloud` = gói JSON
-- `{"email","apiToken"}` niêm phong `jira/cloud` (AAD `bt-jira:v1:cloud:user:<id>`) trong cùng cột `sealed_token`, `token_hint` = dạng che API
-- token. Không cột email riêng. `worklog_jira_link.flavor`: loại Jira của `jira_key` (Server `key`, Cloud `accountId`); liên kết khác loại hiện tại
-- được thay ở lần lưu sau (relink, giữ `linked_at`). Hàng có sẵn (089) là `server`.
ALTER TABLE worklog_jira_pat ADD COLUMN flavor TEXT NOT NULL DEFAULT 'server' CHECK (flavor IN ('server', 'cloud'));
ALTER TABLE worklog_jira_link ADD COLUMN flavor TEXT NOT NULL DEFAULT 'server' CHECK (flavor IN ('server', 'cloud'));
