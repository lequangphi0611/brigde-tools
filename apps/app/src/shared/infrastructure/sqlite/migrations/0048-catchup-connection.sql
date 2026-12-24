-- 174 (tool Slack Catchup, context Catchup): kết nối Slack, mỗi người mỗi workspace một token.
-- Token chỉ lưu dạng niêm phong `v1:<keyId>:<iv>:<ct>:<tag>` (kernel SecretCipher, AAD `bt-slack:v1:user_token:user:<id>:workspace:<id>`)
-- và dạng che. `team_id`, `slack_user_id`, `enterprise_id` theo `auth.test` lúc lưu; không ra trình duyệt hay log.
-- Xoá là xoá hẳn hàng. Không khoá ngoại (như 0020, 0047): application chặn xoá workspace còn kết nối, và id workspace không cấp lại.
CREATE TABLE catchup_connection (
  user_id INTEGER NOT NULL CHECK (user_id > 0),
  workspace_id INTEGER NOT NULL CHECK (workspace_id > 0),
  sealed_token TEXT NOT NULL,
  token_hint TEXT NOT NULL,
  team_id TEXT NOT NULL,
  slack_user_id TEXT NOT NULL,
  enterprise_id TEXT,
  rejected_reason TEXT CHECK (rejected_reason IN ('slack_rejected', 'scope_changed', 'workspace_changed')),
  saved_at TEXT NOT NULL,
  checked_at TEXT NOT NULL,
  PRIMARY KEY (user_id, workspace_id)
) STRICT;
