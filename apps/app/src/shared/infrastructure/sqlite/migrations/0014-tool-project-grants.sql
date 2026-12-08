-- 030 (ADR-0031): quyền truy cập tool và project được cấp của tài khoản member.
-- Admin có mọi quyền ngầm định: không có hàng nào. Thời gian ISO UTC từ Clock.
CREATE TABLE user_tool_grant (
  user_id INTEGER NOT NULL REFERENCES user_account (id) ON DELETE CASCADE,
  tool TEXT NOT NULL,                                  -- id tool (ADR-0028), thuộc danh mục tool cấp được
  granted_at TEXT NOT NULL,
  PRIMARY KEY (user_id, tool)
) STRICT;

CREATE TABLE user_project_grant (
  user_id INTEGER NOT NULL,
  tool TEXT NOT NULL,
  project_id TEXT NOT NULL,                            -- id project của tool (translator: tracked_project.id); mờ với Identity, không FK
  PRIMARY KEY (user_id, tool, project_id),
  FOREIGN KEY (user_id, tool) REFERENCES user_tool_grant (user_id, tool) ON DELETE CASCADE
) STRICT;
